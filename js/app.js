// Schoolmate. No build step: index.html loads this file directly.
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const DEPTH=12,DEEP=17;
let games=[],cur=null,ply=0,run=0;
// engine
let worker,waiter;
function engine(){
  return worker??=new Promise((ok,no)=>{
    const w=new Worker('vendor/stockfish/stockfish.wasm.js');
    const t=setTimeout(()=>no(Error('The chess engine did not start. Try a current Chrome, Edge, Firefox or Safari.')),20000);
    w.onerror=e=>{clearTimeout(t);no(Error('The chess engine could not start. This page has to be served over http, not opened as a file. See the README.'))};
    w.onmessage=e=>{const l=String(e.data);if(l==='uciok'){clearTimeout(t);ok(w)}else waiter?.(l)};
    w.postMessage('uci');
  });
}
let chain=Promise.resolve();
const evalFen=(fen,d=DEPTH,n=1)=>chain=chain.catch(()=>{}).then(()=>evalNow(fen,d,n));
const evalNow=async(fen,d,n)=>{ // score from White's side, in centipawns; n asks for that many different moves
  const w=await engine(),s=fen.split(' ')[1]==='w'?1:-1;
  return new Promise(ok=>{let cp=0,mate=null,pv='';const top=[];
    waiter=l=>{const m=l.match(/score (cp|mate) (-?\d+)/);
      const k=+(l.match(/ multipv (\d+)/)?.[1]||1);
      if(m&&!/bound/.test(l)&&n>1){const v=m[1]==='mate'?Math.sign(+m[2])*10000*s:+m[2]*s;top[k-1]={u:(l.split(' pv ')[1]||'').split(' ')[0],cp:v}}
      if(m&&k===1&&!/bound/.test(l)){mate=m[1]==='mate'?+m[2]*s:null;pv=(l.split(' pv ')[1]||pv);cp=mate!==null?Math.sign(mate)*10000:+m[2]*s}
      if(l.startsWith('bestmove')){waiter=null;ok({cp,mate,pv,best:l.split(' ')[1],...(n>1&&{top})})}};
    w.postMessage('setoption name MultiPV value '+n);w.postMessage('position fen '+fen);w.postMessage('go depth '+d)});
};
const win=cp=>50+50*(2/(1+Math.exp(-0.00368208*Math.max(-1000,Math.min(1000,cp))))-1);
const show=e=>e.mate!==null?'mate':(e.cp>0?'+':'')+(e.cp/100).toFixed(1);
// games
// opening library
const hash=s=>{let a=0xdeadbeef,b=0x41c6ce57;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909);b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909);return(4294967296*(2097151&b)+(a>>>0)).toString(36)};
const ECO=ECO_NAMES.split('\n').map(l=>{const[e,n,p]=l.split('|');return{e,n,p:p.split(' ')}});
const ecoPos=new Map(ECO_POS.split(' ').map(x=>{const[h,i]=x.split(',');return[h,parseInt(i,36)]})),ecoMid=new Set(ECO_MID.split(' '));
const family=n=>n.split(':')[0],under=(a,b)=>a===b||a.startsWith(b+':')||a.startsWith(b+',');
const short=(n,f)=>f&&n!==f&&n.startsWith(f+': ')?n.slice(f.length+2):n;
function identify(g){ // every opening name the game passed through, who made the move that named it, and how long it stayed in known theory
  g.path=[];g.theory=0;let last=-1;
  for(let i=1;i<g.fens.length&&i<=g.theory+8;i++){const h=hash(key(g.fens[i])),x=ecoPos.get(h);
    if(x!==undefined||ecoMid.has(h))g.theory=i;
    if(x!==undefined&&(last<0||ECO[x].n!==ECO[last].n)){g.path.push({ply:i-1,n:ECO[x].n,me:g.mv[i-1].color===g.side});last=x}}
  g.name=last<0?'Unnamed opening':ECO[last].n;g.code=last<0?'':ECO[last].e;
  const of=me=>g.path.filter(p=>p.me===me).pop()?.n||'';g.mineN=of(true);g.oppN=of(false);
}
let focus=[]; // openings being studied: {n: name, s: 'w' or 'b'}
const onFocus=(g,f)=>f.s===g.side&&g.path.some(p=>under(p.n,f.n));
function regroup(g){g.opening=focus.find(f=>onFocus(g,f))?.n||family(g.name);deviate(g)}
// clocks: seconds left after each move, from chess.com's notes in the PGN
const clocks=pgn=>[...pgn.matchAll(/\[%clk (\d+):(\d+):([\d.]+)\]/g)].map(m=>+(m[1]*3600+m[2]*60+ +m[3]).toFixed(1));
const speed=tc=>{if(!tc||tc==='-')return'';if(tc.includes('/'))return'daily';const[a,b]=tc.split('+').map(Number),t=a+40*(b||0);return t<180?'bullet':t<600?'blitz':'rapid'};
const clockText=s=>{if(s<20)return'0:'+s.toFixed(1).padStart(4,'0');const x=Math.floor(s),h=Math.floor(x/3600),m=Math.floor(x/60)%60,z=String(x%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${z}`:`${m}:${z}`};
function clockOf(g,k,p){ // one player's clock at a position, and what their last move cost or gained
  if(!g?.ck)return'';const base=+g.tc.split('+')[0];let i=p-1;if(i>=0&&g.mv[i].color!==k)i--;
  const now=i<0?base:g.ck[i],d=i===p-1&&i>=0?now-(i>1?g.ck[i-2]:base):null,r=d===null?'':Math.abs(d)<10?Math.round(d*10)/10:Math.round(d);
  return`<span class="ck${now<Math.max(10,base*.1)?' low':''}">${d===null?'':`<small>${r>0?'+':r<0?'\u2212':''}${Math.abs(r)}s</small> `}${clockText(now)}</span>`}
function parse(pgn,user){
  const h={};pgn.replace(/^\s*\[(\w+)\s+"(.*)"\]\s*$/gm,(_,k,v)=>h[k]=v);
  if(h.FEN)return null;
  let t=pgn.replace(/^\s*\[\w+\s+".*"\]\s*$/gm,'').replace(/\{[^}]*\}/g,' ').replace(/;.*$/gm,' ');
  while(/\([^()]*\)/.test(t))t=t.replace(/\([^()]*\)/g,' ');
  const c=new Chess(),fens=[c.fen()],mv=[];
  for(const k of t.replace(/\d+\.+/g,' ').replace(/\$\d+/g,' ').split(/\s+/)){
    if(!k||/^(1-0|0-1|1\/2-1\/2|\*)$/.test(k))continue;
    const m=c.move(k,{sloppy:true});if(!m)return null;mv.push(m);fens.push(c.fen())}
  if(!mv.length)return null;
  const u=user.toLowerCase(),W=h.White||'White',B=h.Black||'Black';
  const side=W.toLowerCase()===u?'w':B.toLowerCase()===u?'b':null;if(!side)return null;
  const r=h.Result,res=r==='1/2-1/2'?'D':r==='1-0'?(side==='w'?'W':'L'):r==='0-1'?(side==='b'?'W':'L'):'?';
  const eco=(h.ECOUrl||'').split('/').pop()||h.Opening||'';
  const g={mv,fens,side,res,eco,t:(h.UTCDate||h.Date||'').replace(/\./g,'-')+' '+(h.UTCTime||''),opp:side==='w'?B:W,date:(h.UTCDate||h.Date||'').replace(/\./g,'-'),link:h.Link||'',ev:[],bad:[],bri:[],dev:null,tc:h.TimeControl||''};
  const ck=clocks(pgn);if(ck.length===mv.length&&speed(g.tc)!=='daily'&&g.tc)g.ck=ck;
  identify(g);regroup(g);return g;
}
async function api(u,quiet){
  let r;try{r=await fetch(u,{cache:'no-cache'})}catch{if(!quiet)manual();throw Error('I couldn\'t reach chess.com from here. Tap this month below to download your games, then choose that file. Only new games get analyzed.')}
  if(r.status===404)throw Error('Chess.com has no player with that username.');
  if(!r.ok)throw Error('Chess.com answered with an error ('+r.status+'). Wait a minute and try again.');
  return r.json();
}
const want=o=>{const v=$('op').value;return v==='all'||!focus.length||focus.some(f=>onFocus(o,f))};
async function pull(user,id){
  const {archives=[]}=await api('https://api.chess.com/pub/player/'+encodeURIComponent(user.toLowerCase())+'/games/archives'),out=[],n=+$('n').value;
  for(const a of archives.reverse().slice(0,12)){
    if(id!==run)return out;
    say('Looking through '+a.slice(-7)+', '+out.length+' matching so far');
    for(const g of (await api(a)).games.reverse()){
      if(g.rules!=='chess'||!g.pgn||($('tc').value!=='all'&&g.time_class!==$('tc').value))continue;
      const p=parse(g.pgn,user);if(p&&want(p))out.push(p);if(out.length>=n)return out}
  }
  return out;
}
function manual(){
  const u=encodeURIComponent($('user').value.trim().toLowerCase()),d=new Date();setup(true);$('manual').open=true;$('dl').innerHTML='Download your games: '+[0,1,2].map(i=>{const x=new Date(d.getFullYear(),d.getMonth()-i,1),m=String(x.getMonth()+1).padStart(2,'0');
    return`<a target="_blank" rel="noopener" href="https://api.chess.com/pub/player/${u}/games/${x.getFullYear()}/${m}/pgn">${x.toLocaleString('en',{month:'long',year:'numeric'})}</a>`}).join(', ')}
let hush=0;
const say=(t,quiet)=>{$('status').textContent=t;clearTimeout(hush);$('sw').classList.toggle('on',!quiet);if(!quiet)hush=setTimeout(()=>{if($('bar').hidden&&$('stop').hidden)$('sw').classList.remove('on')},9000)};
const setup=on=>{$('setup').hidden=!on;document.body.classList.toggle('set',on);if(on)scrollTo(0,0);$('menu').setAttribute('aria-expanded',on)};
$('menu').onclick=()=>setup($('setup').hidden);$('closeSetup').onclick=()=>{setup(false);scrollTo(0,0)};
const VAL={p:1,n:3,b:3,r:5,q:9,k:99};
function sacrifice(fen,m){ // can the opponent win real material right after this move?
  const c=new Chess(fen);c.move(m);const got=m.captured?VAL[m.captured]:0;let top=0;
  for(const x of c.moves({verbose:true}))if(x.captured&&VAL[x.captured]>=3){
    const d=new Chess(c.fen());d.move(x);const back=d.moves({verbose:true}).some(y=>y.to===x.to&&y.captured);
    top=Math.max(top,VAL[x.captured]-(back?VAL[x.promotion||x.piece]:0))}
  return top-got>=2;
}
const key=f=>f.split(' ').slice(0,3).join(' ');
let book={w:{},b:{}}; // the exact lines being studied: position -> moves
function loadBook(){
  const nb={w:{},b:{}},bad=[];let n=0;
  $('lines').value.split('\n').forEach((l,i)=>{if(!l.trim())return;
    const m=l.match(/^(.*?)[,\s]+(white|black)\s*:\s*(.+)$/i);if(!m){bad.push(i+1);return}
    const s=m[2].toLowerCase()[0],c=new Chess(),add=[];
    for(const k of m[3].replace(/\d+\.+/g,' ').trim().split(/\s+/)){const f=key(c.fen()),x=c.move(k,{sloppy:true});if(!x){bad.push(i+1);return}add.push([f,x.san])}
    for(const[f,san]of add)(nb[s][f]??={})[san]=m[1].trim();n++});
  book=nb;return{n,bad};
}
function fillPickers(){
  const by=new Map(),all=vg();for(const g of all){const k=g.opening+'|'+g.side;by.set(k,(by.get(k)||0)+1)}
  const v=$('pick').value,favN=all.filter(isFav).length;
  $('pick').innerHTML=(focus.length?`<option value="focus">My openings (${all.filter(g=>focus.some(f=>onFocus(g,f))).length})</option>`:'')+`<option value="all">All games (${all.length})</option><option value="fav">Favorites (${favN})</option>`+
    (r=>r.length?'<optgroup label="Work on">'+r.map(x=>`<option value="${x.v}">${x.t} (${x.n})</option>`).join('')+'</optgroup>':'')(recommend().filter(x=>REC[x.v]))+
    (focus.length?'<optgroup label="Openings I\'m learning">'+focus.map(f=>`<option value="f:${esc(f.n)}|${f.s}">${esc(f.n)} as ${f.s==='w'?'White':'Black'} (${all.filter(g=>onFocus(g,f)).length})</option>`).join('')+'</optgroup>':'')+
    '<optgroup label="By opening">'+[...by].sort((a,b)=>b[1]-a[1]).map(([k,n])=>`<option value="${esc(k)}">${esc(k.slice(0,-2))} as ${k.endsWith('w')?'White':'Black'} (${n})</option>`).join('')+'</optgroup>';
  $('pick').value=v;if($('pick').selectedIndex<0)$('pick').selectedIndex=0;
}
function deviate(g){ // who left the line, judged at the deepest position the game shares with it
  g.dev=g.rt=g.gr=null;
  for(let i=g.mv.length-1;i>=3;i--){const b=book[g.side][key(g.fens[i])];if(!b)continue;
    if(!b[g.mv[i].san])g.dev={ply:i,mine:g.mv[i].color===g.side,want:Object.keys(b),line:Object.values(b)[0]};return}
}
function linesFromPgn(text,side){ // every branch of a PGN, variations included, as one line each
  const out=[];
  for(const part of text.split(/\n(?=\s*\[Event )/)){
    if(/\[FEN /.test(part))continue;
    const nm=((part.match(/\[ChapterName "([^"]*)/)||part.match(/\[Event "([^"]*)/)||[])[1]||'My line').replace(/[:,]+/g,' ').replace(/\s+/g,' ').trim()||'My line';
    const toks=part.replace(/^\s*\[\w+\s+".*"\]\s*$/gm,'').replace(/\{[^}]*\}/g,' ').replace(/;.*$/gm,' ').replace(/\$\d+/g,' ').replace(/\d+\.+/g,' ').replace(/([()])/g,' $1 ').split(/\s+/);
    let line=[];const stack=[],emit=()=>{if(line.length)out.push(`${nm}, ${side}: `+line.map((m,i)=>(i%2?'':i/2+1+'. ')+m).join(' '))};
    for(const k of toks){
      if(!k||/^(1-0|0-1|1\/2-1\/2|\*|[!?]+)$/.test(k))continue;
      if(k==='('){stack.push(line);line=line.slice(0,-1)}else if(k===')'){emit();line=stack.pop()||[]}else line.push(k.replace(/[!?]+$/,''))}
    emit();
  }
  return[...new Set(out)];
}
// games already analyzed are kept in this browser, so nothing is analyzed twice
const same=(a,b)=>a.link?a.link===b.link:a.t===b.t&&a.opp===b.opp&&a.mv.length===b.mv.length;
const newest=()=>games.sort((a,b)=>a.t<b.t?1:a.t>b.t?-1:0);
function keep(){
  const all=games.filter(g=>!g.demo&&!g.base).slice(0,600).map(g=>{const near=new Set(g.bad.flatMap(b=>[b.ply,b.ply+1]));
    return{u:g.mv.map(uciOf).join(' '),pgn:g.mv.map(m=>m.san).join(' '),side:g.side,res:g.res,eco:g.eco,t:g.t,opp:g.opp,date:g.date,link:g.link,tc:g.tc,ck:g.ck,bad:g.bad,bri:g.bri,ev:g.ev.map((e,i)=>({cp:e.cp,mate:e.mate,best:e.best,pv:near.has(i)?(e.pv||'').split(' ').slice(0,6).join(' '):''}))}});
  for(let n=all.length;n>0;n=Math.floor(n/2))try{localStorage.omfGames=JSON.stringify({user:owner,games:all.slice(0,n)});return}catch{}
}
function replay(sans,ucis){ // rebuild positions from stored moves without re-checking legality, which is far faster
  const B='rnbqkbnrpppppppp'.split('').concat(Array(32).fill(''),'PPPPPPPPRNBQKBNR'.split('')),sq=a=>a.charCodeAt(0)-97+8*(8-a[1]);
  let cs='KQkq',half=0,full=1,ep='-';const fen=t=>{let o='';for(let y=0;y<8;y++){let e=0;for(let x=0;x<8;x++){const p=B[y*8+x];if(p){if(e)o+=e;e=0;o+=p}else e++}if(e)o+=e;if(y<7)o+='/'}return`${o} ${t} ${cs||'-'} ${ep} ${half} ${full}`};
  const fens=[fen('w')],mv=[];
  ucis.forEach((u,i)=>{const from=u.slice(0,2),to=u.slice(2,4),pr=u[4],a=sq(from),b=sq(to),p=B[a],l=p.toLowerCase(),color=i%2?'b':'w',m={color,from,to,piece:l,san:sans[i]};
    if(pr)m.promotion=pr;if(B[b])m.captured=B[b].toLowerCase();
    if(l==='p'&&from[0]!==to[0]&&!B[b]){m.captured='p';B[b+(color==='w'?8:-8)]=''}
    B[a]='';B[b]=pr?(color==='w'?pr.toUpperCase():pr):p;
    if(l==='k'){cs=cs.replace(color==='w'?/[KQ]/g:/[kq]/g,'');if(Math.abs(a-b)===2){const k=b>a;B[k?b+1:b-2]='';B[k?b-1:b+1]=color==='w'?'R':'r'}}
    for(const[q,c]of[['h1','K'],['a1','Q'],['h8','k'],['a8','q']])if(from===q||to===q)cs=cs.replace(c,'');
    ep=l==='p'&&Math.abs(a-b)===16?from[0]+(color==='w'?3:6):'-';half=l==='p'||m.captured?0:half+1;if(color==='b')full++;
    mv.push(m);fens.push(fen(color==='w'?'b':'w'))});
  return{mv,fens};
}
function restore(g){let r;if(g.u)r=replay(g.pgn.split(' '),g.u.split(' '));else{const c=new Chess(),fens=[c.fen()],mv=[];for(const k of g.pgn.split(' ')){mv.push(c.move(k));fens.push(c.fen())}r={mv,fens}}
  const x={...g,...r,t:(g.t||'').replace(/\./g,'-'),dev:null};tagMiss(x);identify(x);regroup(x);return x}
let owner='';
async function analyze(g,id,tick){
  for(let i=0;i<g.fens.length;i++){
    if(id!==run)return false;
    const c=new Chess(g.fens[i]);
    g.ev[i]=c.in_checkmate()?{cp:c.turn()==='w'?-10000:10000,mate:0,best:null}:c.game_over()?{cp:0,mate:null,best:null}:await evalFen(g.fens[i]);
    if(i&&g.mv[i-1].color===g.side){
      const s=g.side==='w'?1:-1,m=g.mv[i-1];let d=win(g.ev[i-1].cp*s)-win(g.ev[i].cp*s);
      if(book[g.side][key(g.fens[i-1])]?.[m.san]){tick((i+1)/g.fens.length);continue}
      if(d>=8){g.ev[i-1]=await evalFen(g.fens[i-1],DEEP);if(g.ev[i].best)g.ev[i]=await evalFen(g.fens[i],DEEP);d=win(g.ev[i-1].cp*s)-win(g.ev[i].cp*s)}
      const b=g.ev[i-1].best;
      if(d>=10&&b&&b!==m.from+m.to+(m.promotion||'')){
        const x=new Chess(g.fens[i-1]).move(b,{sloppy:true});
        g.bad.push({ply:i-1,drop:d,kind:d>=15?'Blunder':'Mistake',best:x?x.san:b})}
      else if((d<=2||b===m.from+m.to+(m.promotion||""))&&g.ev[i].mate===null&&win(g.ev[i-1].cp*s)<90&&win(g.ev[i].cp*s)>=48&&sacrifice(g.fens[i-1],m))g.bri.push(i-1);
    }
    tick((i+1)/g.fens.length);
  }
  return true;
}
let running=false,fresh=[];
async function start(get,demo,quiet){ // quiet: a background check, so leave whatever you are doing alone
  if(!quiet&&mode==='exp')setMode('rev');if(!demo&&!quiet){setup(false);scrollTo(0,0)}
  running=true;fresh=[];$('seeNew').hidden=true;
  const id=++run,user=$('user').value.trim().toLowerCase();
  if(demo||user!==owner||games.some(g=>g.demo)){games=[];cur=null}
  owner=demo?'':user;if(!quiet)look=true;ver++;fillPickers();render();$('stop').hidden=!!demo;$('go').disabled=$('paste').disabled=!demo;
  try{
    const found=await get(id);if(id!==run)return;
    if(!found.length)throw Error('No matching games found. Try "Everything" or another time control.');
    const q=found.filter(g=>!games.some(x=>same(x,g)));
    $('bar').hidden=false;
    for(let i=0;i<q.length;i++){
      say('Analyzing game '+(i+1)+' of '+q.length+(i?'. You can start practicing now.':''));
      if(!await analyze(q[i],id,p=>$('bar').value=(i+p)/q.length))return;
      q[i].demo=demo;tagMiss(q[i]);deviate(q[i]);games.push(q[i]);if(!demo)fresh.push(q[i]);newest();ver++;fillPickers();if(!cur){cur=q[i];ply=stops(cur)[0]?.p??0}render();if(!demo)keep();
    }
    say(demo?'This is a sample game. Enter your chess.com username to see your own.':(q.length?'Done. '+q.length+' new game'+(q.length>1?'s':'')+' analyzed.':'Nothing new to analyze.')+' '+games.length+' loaded in all.');
  }catch(e){if(id===run)say(e.message)}
  finally{if(id===run)idle()}
}
function offer(){ // jump straight to what was just analyzed
  if(!fresh.length)return;clearTimeout(hush);const n=fresh.length;$('seeNew').hidden=false;$('seeNew').textContent=n>1?`Review your ${n} new games`:`Review your new game vs ${fresh[0].opp}`}
const idle=()=>{running=false;$('stop').hidden=$('bar').hidden=true;offer();$('go').disabled=$('paste').disabled=false};
const no=p=>Math.floor(p/2)+1+(p%2?'...':'.');
const moments=g=>[
  ...g.bad.map(b=>({p:b.ply,k:b.kind,c:'',t:`${no(b.ply)} ${esc(g.mv[b.ply].san)}, better was ${esc(b.best)}`,r:'−'+Math.round(b.drop)+'%'})),
  ...g.bri.map(p=>({p,k:'Brilliant',c:'gd',t:`${no(p)} ${esc(g.mv[p].san)}, a sacrifice that works`,r:''})),
  ...greats(g).filter(()=>every).map(p=>({p,k:'Great',c:'gd',t:`${no(p)} ${esc(g.mv[p].san)}, punishes their slip`,r:''})),
  ...(g.dev?[{p:g.dev.ply,k:g.dev.mine?'Off book':'New move',c:'dv',t:`${no(g.dev.ply)} ${esc(g.mv[g.dev.ply].san)}, ${g.dev.mine?'your line is':'your line expects'} ${esc(g.dev.want.join(' or '))}`,r:''}]:[])
].sort((a,b)=>a.p-b.p);
const PN={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen'};
function auto(g,p){ // plain-words note built from the engine lines, for games without a written one
  const b=g?.bad.find(z=>z.ply===p);if(!b)return'';
  const e=g.ev[p],r=g.ev[p+1],me=g.mv[p].san,go=(f,u)=>{const c=new Chess(f),m=u&&c.move(u,{sloppy:true});return m?{m,c}:null};
  const a=go(g.fens[p+1],r.best),z=go(g.fens[p],e.best);let t='';
  const s=g.side==='w'?1:-1;
  if(r.mate!==null&&r.mate*s<0)t=`${me} lets your opponent force mate, starting with ${a?.m.san}.`;
  else if(a)t=a.m.captured?`After ${me}, your opponent can take your ${PN[a.m.captured]} with ${a.m.san}.`:`After ${me}, your opponent's strongest answer is ${a.m.san}.`;
  if(z){if(z.c.in_checkmate())t+=` ${b.best} was checkmate.`;
    else if(e.mate!==null&&e.mate*s>0)t+=` ${b.best} starts a forced mate in ${Math.abs(e.mate)}.`;
    else{const l=sanLine(g.fens[p],e.pv).split(' ').slice(0,4);t+=z.m.captured?` ${b.best} takes a ${PN[z.m.captured]} instead.`:` ${b.best} was stronger.`;if(l.length>1)t+=` The engine expects ${l.join(', ')}.`}}
  return t;
}
const RT={Brilliant:['#0b8f88','!!'],Great:['#3a6fae','!'],Best:['#3f7f22','M12 4l2.4 5.2 5.6.7-4.1 3.9 1.1 5.6-5-2.8-5 2.8 1.1-5.6L4 9.9l5.6-.7z'],Excellent:['#5a9236','M5 11h3v8H5zM9 11l4-7c1.6 0 2.2 1.2 1.8 2.6L14.2 9H19c1 0 1.6.9 1.4 1.8l-1.5 6.8c-.2.9-.9 1.4-1.8 1.4H9z'],Good:['#6c8f5e','M5 12.5l2.2-2.2 3.3 3.3L17 7l2.2 2.2-8.7 8.7z'],Book:['#946640','M4 6.5c3-1 5.500-1 7.300.8v11.400c-1.800-1.700-4.300-1.700-7.300-.8zM20 6.500c-3-1-5.500-1-7.300.8v11.400c1.800-1.700 4.300-1.700 7.300-.8z'],Inaccuracy:['#f0bd2c','?!'],Mistake:['#d8701a','?'],Miss:['#e2574a','M7.500 5.500L12 10l4.500-4.500 2 2L14 12l4.500 4.500-2 2L12 14l-4.500 4.500-2-2L10 12 5.500 7.500z'],Blunder:['#b3231b','??']};
const icon=(k,at='class="ic"')=>{const[col,g]=RT[k]||RT.Good,ink=k==='Inaccuracy'?'#2a1438':'#fff';
  return`<svg ${at} viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11.500" fill="${col}" stroke="#fff"/>${g.length<3?`<text x="12" y="17.500" text-anchor="middle" font-size="15.500" font-weight="800" font-family="Arial,sans-serif" fill="${ink}">${g}</text>`:`<path d="${g}" fill="${ink}"/>`}</svg>`};
const grade=d=>d>=15?'Blunder':d>=10?'Mistake':d>=5?'Inaccuracy':d>2?'Good':'Excellent';
const lost=(g,i)=>{const s=g.mv[i].color==='w'?1:-1;return win(g.ev[i].cp*s)-win(g.ev[i+1].cp*s)};
const uciOf=m=>m.from+m.to+(m.promotion||'');
function rate(g,i,deep){ // move type for either player
  const m=g.mv[i],mine=m.color===g.side;
  if(book[g.side][key(g.fens[i])]?.[m.san])return'Book';
  if(mine){const b=g.bad.find(z=>z.ply===i);if(b)return b.kind;if(g.bri.includes(i))return'Brilliant'}
  if(i<g.theory&&(i<2||lost(g,i)<10)&&(h=>ecoPos.has(h)||ecoMid.has(h))(hash(key(g.fens[i+1]))))return'Book';
  const top=uciOf(m)===g.ev[i].best||/#/.test(m.san),d=top?0:lost(g,i),s=m.color==='w'?1:-1;
  if(deep&&!mine&&d<=2&&g.ev[i+1].mate===null&&win(g.ev[i].cp*s)<90&&win(g.ev[i+1].cp*s)>=48&&sacrifice(g.fens[i],m))return'Brilliant';
  if(top){const pr=g.mv[i-1];return i&&lost(g,i-1)>=10&&uciOf(pr)!==g.ev[i-1].best&&pr.to!==m.to&&win(g.ev[i+1].cp*s)>=50?'Great':'Best'}
  if(d>=10&&i&&lost(g,i-1)>=10&&win(g.ev[i+1].cp*s)>=win(g.ev[i-1].cp*s)-5)return'Miss';
  return grade(d);
}
const rates=g=>g.rt??=g.mv.map((_,i)=>rate(g,i,true));
const greats=g=>g.gr??=g.mv.map((m,i)=>m.color===g.side&&rate(g,i)==='Great'?i:-1).filter(i=>i>=0);
function tagMiss(g){ // a miss: they slipped, and this move let them off without making things worse than before
  const s=g.side==='w'?1:-1;for(const b of g.bad){const i=b.ply;if(i&&lost(g,i-1)>=10&&win(g.ev[i+1].cp*s)>=win(g.ev[i-1].cp*s)-5)b.kind='Miss'}}
const wdl=a=>['W','D','L'].map(r=>a.filter(g=>g.res===r).length+r).join('\u00a0'),pct=a=>Math.round(100*a.reduce((t,g)=>t+(g.res==='W'?1:g.res==='D'?.5:0),0)/a.length)+'%';
const day=d=>{const m=/^(\d{4})-(\d\d)-(\d\d)/.exec(d);return m?`${+m[2]}/${+m[3]}/${m[1].slice(2)}`:d||''}; // 12/25/26
const result=g=>`<b class="res ${g.res==='W'?'won':g.res==='L'?'lost':''}">${({W:'Won',L:'Lost',D:'Draw'})[g.res]||'Unfinished'}</b>`;
const phase=(g,p)=>p<24?'early':(g.fens[p].split(' ')[0].match(/[qrbn]/gi)||[]).length<=6?'end':'mid', PH=['early','mid','end'];
let flip=false,bot=false,look=true,tip=null,every=false,mode='try',ver=0,sel=null,att=null,ex=null,hinted=false,done={},checking=0;
const gid=g=>g.link||g.opp+g.date+g.mv.length,id=(g,p)=>gid(g)+'#'+p;
// hidden games leave every list, count and recommendation, but stay saved so they aren't downloaded again
let hid=new Set(),hver=0;const isHid=g=>hid.has(gid(g)),vg=()=>hid.size?games.filter(g=>!isHid(g)):games;
let favs=new Set();const isFav=g=>favs.has(gid(g));
const isPz=(g,p)=>mode==='try'&&!!g&&g.bad.some(b=>b.ply===p);
const open=(g,p)=>isPz(g,p)&&!done[id(g,p)];
const mark=v=>{done[id(cur,ply)]=v;savePrefs()};
const pk=()=>$('pick').value,ph=()=>$('ph').value;
// recommended practice: the few things costing you the most, each a set of your own puzzles
const at=(fen,q)=>{let x=0;for(const ch of fen.split(' ')[0].split('/')[8-q[1]]){if(+ch)x+=+ch;else x++;if(x>q.charCodeAt(0)-97)return+ch?'':ch.toLowerCase()}return''};
const REC={'r:mate':(g,b)=>{const e=g.ev[b.ply];return e.mate!==null&&e.mate*(g.side==='w'?1:-1)>0&&Math.abs(e.mate)<=3},
  'r:hang':(g,b)=>{const r=g.ev[b.ply+1]?.best;return!!r&&!g.mv[b.ply].captured&&!REC['r:mate'](g,b)&&/[nbrq]/.test(at(g.fens[b.ply+1],r.slice(2,4)))}};
let recMemo={};
function recommend(){
  const real=vg().filter(g=>!g.demo),k=hver+'|'+real.length+'|'+focus.map(f=>f.n+f.s).join();if(recMemo.k===k)return recMemo.v;const v=[];
  const by=new Map();for(const g of real){const o=g.opening+'|'+g.side;by.has(o)?by.get(o).push(g):by.set(o,[g])}
  const worst=[...by].filter(([,a])=>a.length>=4).map(([o,a])=>({o,a,s:parseInt(pct(a)),n:a.reduce((t,g)=>t+g.bad.length,0)})).filter(x=>x.s<50&&x.n).sort((x,y)=>(50-y.s)*y.a.length-(50-x.s)*x.a.length)[0];
  if(worst)v.push({v:worst.o,t:brief1(worst.o.slice(0,-2),24),as:worst.o.endsWith('w')?'as White, ':'as Black, ',d:`${worst.o.slice(0,-2)} is where you lose the most points: ${wdl(worst.a)}.`,n:worst.n});
  for(const[r,t,d]of[['r:hang','Loose pieces',n=>`After each of these moves, their best reply takes one of your pieces.`],['r:mate','Missed mates',n=>`You had checkmate in three or less in each of these.`]]){
    const n=real.reduce((s,g)=>s+g.bad.filter(b=>REC[r](g,b)).length,0);if(n>1)v.push({v:r,t,d:d(n),n})}
  recMemo={k,v};return v}
function drawRecs(){
  const v=mode==='try'?recommend():[];$('recs').hidden=!v.length;if(!v.length)return;const on=pk();
  const act=v.find(x=>x.v===on),h='<span>Work on</span>'+v.map(x=>`<button data-v="${esc(x.v)}" aria-pressed="${x===act}"><strong>${esc(x.t)}</strong><span>${x.as||''}${x.n} puzzle${x.n>1?'s':''}</span></button>`).join('')+(act?'<button data-v="all"><strong>Everything</strong><span>All puzzles</span></button>':'');
  if($('recs').dataset.h!==h){$('recs').dataset.h=h;$('recs').innerHTML=h} // unchanged: keep the row's scroll position
  if(act)$('prog').textContent=act.d+' '+$('prog').textContent}
function practice(v){if(mode!=='try')setMode('try');$('ph').value='';noF();if(![...$('pick').options].some(o=>o.value===v))return;$('pick').value=v;$('pick').onchange();scrollTo(0,0)}
$('recs').onclick=e=>{const b=e.target.closest('button');if(b)practice(b.dataset.v)};
// finding games: words typed in the box plus the filter chips
let F={q:'',r:[],s:[],c:[],x:[]},gMax=40,seeHid=false;
const noF=()=>{F={q:'',r:[],s:[],c:[],x:[]};$('gq').value=''},anyF=()=>!!(F.q.trim()||F.r.length||F.s.length||F.c.length||F.x.length);
const hay=g=>g.hay??=' '+plain(`${g.opp} ${g.name} ${g.code} ${({W:'won',L:'lost',D:'draw'})[g.res]||''} ${speed(g.tc)} ${g.side==='w'?'white':'black'} ${/^\d{4}-\d\d-\d\d/.test(g.date)?new Date(g.date+'T12:00').toLocaleString('en',{month:'long',year:'numeric'}):''}`)+' ';
const wordsIn=g=>F.q.toLowerCase().split(/\s+/).filter(Boolean).every(t=>{
  if(/^\d{1,2}\/[\d/]*$/.test(t)){const[a,b,c]=t.split('/'),[m,d,y]=day(g.date).split('/');return a===m&&(!b||(c===undefined?!!d?.startsWith(b):b===d))&&(!c||y===c.slice(-2))}
  return plain(t).split(' ').filter(Boolean).every(w=>hay(g).includes(w.length<3?' '+w:w))});
const found1=g=>(!F.r.length||F.r.includes(g.res))&&(!F.s.length||F.s.includes(speed(g.tc)))&&(!F.c.length||F.c.includes(g.side))&&(!F.x.includes('fav')||isFav(g))&&(!F.x.includes('bri')||g.bri.length>0)&&(!F.q.trim()||wordsIn(g));
const fits=g=>{const v=pk();return!isHid(g)&&found1(g)&&(v==='all'||(REC[v]?g.bad.some(b=>REC[v](g,b)):v.startsWith('f:')?onFocus(g,{n:v.slice(2,-2),s:v.slice(-1)}):(v==='focus'?focus.some(f=>onFocus(g,f)):v==='fav'?isFav(g):
  g.opening+'|'+g.side===v)))};
const stops=g=>{if(g.sv===ver)return g.sl;g.sv=ver;const R=REC[pk()];
  return g.sl=!fits(g)?[]:(R?moments(g).filter(x=>g.bad.some(b=>b.ply===x.p&&R(g,b))):ph()?moments(g).filter(x=>phase(g,x.p)===ph()):mode==='try'&&pk().includes('|')?moments(g):keys(g)).filter(x=>mode!=='try'||isPz(g,x.p))};
const shown=()=>{const v=vg(),l=v.filter(g=>stops(g).length||(g===cur&&mode==='rev'&&fits(g)));return l.length?l:v.filter(fits)};
const spot=()=>look||!ply||open(cur,ply)?ply:ply-1;
const clear=keep=>{if(!keep)look=true;sel=att=ex=null;lastSay='';hinted=false;checking++};
const keys=g=>{const m=moments(g);
  const top=new Set([...g.bad].sort((a,b)=>b.drop-a.drop).slice(0,3).map(b=>b.ply));return m.filter(x=>top.has(x.p)||x.c==='gd'||(x.c==='dv'&&g.dev.mine))};
const seen=g=>every?moments(g):stops(g);
function render(){
  const inn=vg().filter(fits),rec=(list,k)=>{const by=new Map();for(const g of list){const n=k(g);if(n)by.has(n)?by.get(n).push(g):by.set(n,[g])}return[...by].sort((a,b)=>b[1].length-a[1].length)};
  const pl=a=>a.length+' game'+(a.length>1?'s':'');
  const side=g=>g.side==='w'?'White':'Black',none='<tr><td colspan="5" class="mute">Results appear here as each game finishes.</td></tr>';
  $('sum').innerHTML=rec(inn,g=>g.opening+'|'+g.side).slice(0,12).map(([k,a])=>`<tr><td><button class="link" data-k="${esc(k)}">${esc(k.slice(0,-2))}</button><span class="sub">As ${side(a[0])}, ${pl(a)} <b class="nw">${wdl(a)}</b></span></td><td>${pct(a)}</td><td>${(a.reduce((t,g)=>t+g.bad.length,0)/a.length).toFixed(1)}</td></tr>`).join('')||none;
  $('opp').innerHTML=rec(inn.filter(g=>g.oppN),g=>g.oppN+'|'+g.side).slice(0,12).map(([k,a])=>`<tr><td><button class="link" data-n="${esc(k.slice(0,-2))}" data-s="${a[0].side}">${esc(k.slice(0,-2))}</button><span class="sub">You had ${side(a[0])}, ${pl(a)} <b class="nw">${wdl(a)}</b></span></td><td>${pct(a)}</td></tr>`).join('')||none;
  const vis=shown(),at=Math.max(0,vis.indexOf(cur)),lo=Math.floor(at/10)*10;
  $('list').innerHTML=(vis.length>10?`<p class="mute gs">Games ${lo+1} to ${Math.min(lo+10,vis.length)} of ${vis.length}</p>`:'')+vis.slice(lo,lo+10).map(g=>[g,games.indexOf(g)]).map(([g,i])=>`<div class="g"><h3>${isFav(g)?'<span class="star" aria-label="Favorite">★</span> ':''}${esc(g.name)} <span>vs ${esc(g.opp)} ${result(g)} ${day(g.date)}</span></h3>${
    ''}${seen(g).map(x=>`<button class="m ${x.c}" data-g="${i}" data-p="${x.p}" aria-current="${g===cur&&spot()===x.p}">${`<b>${x.c==='dv'?'':icon(x.k)}${x.k}</b>`}<span>${open(g,x.p)?`${no(x.p)} you played ${esc(g.mv[x.p].san)}. Find better.`:x.t}</span><span>${x.r}</span></button>`).join('')||'<p class="mute">Nothing big. Clean game.</p>'}</div>`).join('');
  $('copy').disabled=!games.length;
  $('savedRow').hidden=!games.some(g=>!g.demo);
  draw();
}
// pieces are drawn shapes, not text: phones swap the pawn character for an emoji
document.body.insertAdjacentHTML('beforeend','<svg width="0" height="0" style="position:absolute" aria-hidden="true">'+Object.entries(PIECE_ART).map(([k,v])=>`<symbol id="pc-${k}" viewBox="0 0 45 45">${v}</symbol>`).join('')+'</svg>');
function draw(){
  const pz=open(cur,ply),fw=pz||look,at0=fw?ply:ply-1,hid=!fw&&open(cur,at0),lm=ex?ex.mv[ex.mv.length-1]:att||cur?.mv[ply-1],f=(cur?.side==='b')!==flip,c=new Chess(ex?ex.fens[ex.fens.length-1]:att?att.fen:cur?cur.fens[ply]:undefined),xy=s=>{const x=s.charCodeAt(0)-97,y=8-s[1];return f?[7-x,7-y]:[x,y]};
  let o='';const lab=(x,y,t,d)=>`<text x="${x}" y="${y}" font-size="17" fill="${d?'#fff':'#4b2464'}" font-family="sans-serif">${t}</text>`;
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){const s='abcdefgh'[f?7-x:x]+(f?y+1:8-y),d=(x+y)%2,p=c.get(s);
    o+=`<rect x="${x*100}" y="${y*100}" width="100" height="100" fill="${lm&&(s===lm.from||s===lm.to)?(d?'#c79a35':'#f3da85'):d?'#8e6aa8':'#efe6f5'}"/>`+(x?'':lab(5,y*100+20,s[1],d))+(y<7?'':lab(x*100+84,793,s[0],d));
    if(p)o+=`<use data-q="${s}" href="#pc-${p.color+p.type}" x="${x*100+4}" y="${y*100+4}" width="92" height="92"/>`}
  const arr=(a,b,col)=>{const[p,q]=[xy(a),xy(b)].map(v=>v.map(n=>n*100+50)),dx=q[0]-p[0],dy=q[1]-p[1],l=Math.hypot(dx,dy),ux=dx/l,uy=dy/l,e=[q[0]-ux*34,q[1]-uy*34];
    return`<g opacity=".85"><path d="M${p}L${e}" stroke="${col}" stroke-width="15"/><path d="M${[q[0]-ux*2,q[1]-uy*2]}L${[e[0]-uy*24,e[1]+ux*24]}L${[e[0]+uy*24,e[1]-ux*24]}Z" fill="${col}"/></g>`};
  const mk=(q,h)=>{const[x,y]=xy(q);return h==='sq'?`<rect x="${x*100+4}" y="${y*100+4}" width="92" height="92" fill="none" stroke="#e08a00" stroke-width="8"/>`:`<circle cx="${x*100+50}" cy="${y*100+50}" r="${c.get(q)?44:14}" fill="${c.get(q)?'none':'#e08a00'}" stroke="#e08a00" stroke-width="7"/>`};
  const m=cur?.mv[at0],b=cur?.bad.find(z=>z.ply===at0),e=cur?.ev[at0];
  if(ex){}
  else if(pz){
    if(att){if(att.reply)o+=arr(att.reply.slice(0,2),att.reply.slice(2,4),'#d93a1f')}
    else if(hinted)o+=mk(e.best.slice(0,2),'sq')
  }else if(fw&&b&&e.best&&tip!==false)o+=arr(e.best.slice(0,2),e.best.slice(2,4),'#0f7fae');
  if(m&&fw&&!pz&&!ex)o+=arr(m.from,m.to,b?'#d93a1f':'#6b6072');
  const pin=(k,q,left)=>{if(!k)return;const[x,y]=xy(q);o+=icon(k,`x="${x*100+(left?1:55)}" y="${y*100+1}" width="44" height="44"`)};
  const own=ex&&bot&&ex.mv.length>1&&ex.mv[ex.mv.length-1].color!==cur.side?ex.mv.length-2:-1; // against Stockfish, your own move keeps its icon after the reply
  if(own>=0){const A=own?ex.ev[own]:cur.ev[ply],B=ex.ev[own+1],l=ex.mv[own];if(A&&B&&!A.err&&!B.err)pin(rateTry(A,B,ex.fens[own],l,ex.fens[own+1]),l.to,l.to===ex.mv[own+1].to)}
  if(ex){if(ex.mv.length){const i=ex.mv.length-1,A=i?ex.ev[i]:cur.ev[ply],B=c.in_checkmate()?{cp:c.turn()==='w'?-10000:10000}:c.game_over()?{cp:0}:ex.ev[i+1],l=ex.mv[i];
    const k=i===0&&cur.sh?.k&&uciOf(l)===cur.sh.m[0]?cur.sh.k:mode==='exp'&&kind(ex.fens[i],l,ex.fens[i+1],A);if(k)pin(k,l.to);else if(A&&B&&!A.err&&!B.err)pin(rateTry(A,B,ex.fens[i],l,ex.fens[i+1]),l.to)}}
  else if(att){if(att.ev)pin(rateTry(cur.ev[ply],att.ev,cur.fens[ply],att),att.to)}
  else if(m&&!pz){pin(rates(cur)[at0],m.to);if(fw&&b&&tip!==false&&e.best&&e.best.slice(2,4)!==m.to)pin('Best',e.best.slice(2,4))}
  const bv=ex?ex.ev[ex.fens.length-1]:cur?.ev[ply],free=cur&&(ex||!pz);
  const auto1=!ex&&fw&&!pz&&!!b,shows=tip??auto1; // mistakes show the better move until you hide it
  $('best').hidden=!free;$('bestT').hidden=!free||!tip;$('best').setAttribute('aria-pressed',shows);for(const k of['aria-label','title'])$('best').setAttribute(k,shows?'Hide best move':'Show best move');$('best').dataset.on=shows?1:'';
  if(free&&tip){
    const over=c.game_over(),bm=!over&&bv?.best&&new Chess(c.fen()).move(bv.best,{sloppy:true}),side=c.turn()===cur.side?'you':cur.opp;
    let t=over?'The game is over here.':bv?.err?bv.err:bm?`Best move for ${side}: ${bm.san}.`:'Checking...';
    if(!ex&&!fw&&m&&!hid&&!b&&e?.best&&uciOf(m)!==e.best){const w=new Chess(cur.fens[at0]).move(e.best,{sloppy:true});if(w)t+=` Instead of ${m.san}, Stockfish liked ${w.san}.`}
    $('bestT').textContent=t;
    if(bm&&!gmOn()&&!(fw&&b&&!ex)){o+=arr(bm.from,bm.to,'#0f7fae');pin('Best',bm.to)}
  }
  const gm=guideMove();if(gm&&!sel)o+=arr(gm.from,gm.to,'#0f7fae');
  if(sel){o+=mk(sel,'sq');for(const x of c.moves({square:sel,verbose:true}))o+=mk(x.to)}
  $('board').innerHTML=o;
  if(slide&&lm&&lm.to===slide.to){const el=$('board').querySelector(`[data-q="${lm.to}"]`),past=performance.now()-slide.t;
    if(past<220&&el?.animate&&!matchMedia('(prefers-reduced-motion:reduce)').matches){const[a,b]=[xy(lm.from),xy(lm.to)];el.animate([{transform:`translate(${(a[0]-b[0])*100}px,${(a[1]-b[1])*100}px)`},{transform:'none'}],{duration:220,delay:-past,easing:'ease-out'})}}
  const lv=!cur?{cp:0,mate:null}:ex?(c.in_checkmate()?{cp:c.turn()==='w'?-10000:10000,mate:0}:c.game_over()?{cp:0,mate:null}:ex.ev[ex.fens.length-1]):att?att.ev:cur.ev[ply];
  if(lv&&!lv.err){const w=lv.mate!==null?(lv.cp>0?100:0):Math.max(4,Math.min(96,win(lv.cp))),up=w>=50,wb=!f; // wb: White sits at the bottom
    const t=lv.mate!==null?(lv.mate?'M'+Math.abs(lv.mate):'#'):(Math.abs(lv.cp)/100).toFixed(Math.abs(lv.cp)>=1000?0:1);
    $('wh').style.height=w+'%';$('wh').style.top=wb?'auto':'0';$('wh').style.bottom=wb?'0':'auto';
    $('evn').textContent=t;$('evn').style.color=up?'#1f1528':'#fff';const bot=up===wb;$('evn').style.top=bot?'auto':'2px';$('evn').style.bottom=bot?'2px':'auto';
    $('bar2').setAttribute('aria-label',lv.mate!==null?(up?'White':'Black')+' has mate':Math.abs(lv.cp)<25?'About even':(up?'White':'Black')+' is ahead by '+t)}
  const left={w:{p:0,n:0,b:0,r:0,q:0},b:{p:0,n:0,b:0,r:0,q:0}},worth={p:1,n:3,b:3,r:5,q:9};
  for(const ch of c.fen().split(' ')[0]){const t=ch.toLowerCase();if(t in worth)left[ch===t?'b':'w'][t]++}
  const lg=live(),pts=k=>Object.entries(left[k]).reduce((a,[t,n])=>a+n*worth[t],0),bar=k=>{
    const v=k==='w'?'b':'w',up=pts(k)-pts(v),took=Object.entries({p:8,n:2,b:2,r:2,q:1}).map(([t,n],_,all)=>[t,Math.max(0,n-left[v][t]-(t==='p'?all.reduce((a,[q,m])=>a+(q==='p'?0:Math.max(0,left[v][q]-m)),0):0))]).filter(x=>x[1]);
    return`<span class="n"><b>${!cur?(k==='w'?'White':'Black'):mode==='exp'?(k==='w'?'White':'Black')+(k===cur.side?' (you)':''):k===cur.side?'You':esc(cur.opp)}</b><span>${lg?esc(playing(lg,k)):''}</span>${mode==='exp'?'':clockOf(cur,k,ply)}</span><span class="c" role="img" aria-label="Captured: ${took.map(([t,n])=>n+' '+PN[t]+(n>1?'s':'')).join(', ')||'nothing'}">${took.map(([t,n])=>`<span>${`<svg class="pc" viewBox="0 0 45 45"><use href="#pc-${v+t}"/></svg>`.repeat(n)}</span>`).join('')}</span>${up>0?`<span class="u" aria-label="Ahead by ${up}">+${up}</span>`:''}`};
  $('mTop').innerHTML=bar(f?'w':'b');$('mBot').innerHTML=bar(f?'b':'w');$('board').classList.toggle('play',!!cur&&!att?.wait);$('prev').disabled=!cur||(!ply&&!ex&&!att)||(mode==='exp'&&!ex?.mv.length);$('next').disabled=!cur||(ex?!ex.redo?.length:att?!att.reply:ply>=cur.mv.length);
  const nm=m?`${no(at0)} ${esc(m.san)}`:'',af=m?show(cur.ev[at0+1]):'';
  $('cap').innerHTML=!cur?'':!m?(ply?'End of the game.':'Start of the game.'):hid?`<strong>${nm}</strong>. There's a better move here. Tap Previous move to find it.`:b?`<strong>${b.kind}: ${nm}</strong>${fw?' (red)':''}${tip===false?'. There was a stronger move':`. Stockfish prefers <strong>${esc(b.best)}</strong>${fw?' (blue)':''}`}. Eval went from ${show(e)} to ${af}; plus is good for White.`:cur.bri.includes(at0)?`<strong>Brilliant: ${nm}</strong>. You gave up material and the position holds. Eval ${af}.`:`<strong>${rates(cur)[at0]}: ${nm}</strong>. Eval ${af}.`;
  if(cur&&m&&!hid&&cur.dev?.ply===at0)$('cap').innerHTML+=` ${cur.dev.mine?'You':'Your opponent'} left your ${esc(cur.dev.line)} line here. It has <strong>${esc(cur.dev.want.join(' or '))}</strong>.`;
  const nt=hid||!m||(b&&tip===false)?'':
    auto(cur,at0);$('note').hidden=!nt;$('note').textContent=nt||'';
  if(pz){$('cap').textContent='';$('note').hidden=true}
  const onPz=fw&&isPz(cur,ply),all=[...new Set(vg().flatMap(g=>stops(g).map(x=>id(g,x.p))))];
  $('pz').hidden=!onPz;
  if(onPz){
    const at=all.indexOf(id(cur,ply));$('prog').textContent=(at<0?'':`Puzzle ${at+1} of ${all.length}. `)+`You found ${all.filter(k=>done[k]==='ok').length} so far.`;
    $('fb').textContent=pz?(att?att.say:`You're ${cur.side==='w'?'White':'Black'}. In the game you played ${m.san}. Tap a piece, then a square, to play something better.`):done[id(cur,ply)]==='ok'?(lastSay||'You found it.'):`The better move is ${b.best}.`;
    $('again').hidden=!pz||!att||att.wait;$('hint').hidden=$('reveal').hidden=!pz||!!att;
  }
  $('tally').hidden=!cur||mode==='try';drawRecs();
  if(cur&&mode!=='try'){const R=rates(cur),n=(k,me)=>R.filter((x,i)=>x===k&&(cur.mv[i].color===cur.side)===me).length;$('tOpp').textContent=cur.opp;
    $('tb').innerHTML=Object.keys(RT).map(k=>`<tr><td>${icon(k)}${k}</td>${[true,false].map(me=>{const c=n(k,me);return`<td>${c?`<button data-k="${k}" data-me="${me?1:''}" aria-label="${k}, ${me?'yours':'theirs'}: ${c}. Go to the next one">${c}</button>`:0}</td>`}).join('')}</tr>`).join('')}
  drawMoves()
  $('exb').hidden=!ex;const noBot=!cur||(!ex&&((pz&&(!att||att.wait))||c.game_over()));$('exBot').hidden=noBot;$('key').hidden=!!ex||mode==='exp';$('exBot').setAttribute('aria-pressed',!!ex&&bot);$('tip').hidden=!cur||!!ex||(pz&&(!att||att.wait));
  if(ex){
    $('pz').hidden=$('cap').hidden=true;$('note').hidden=true;
    const n0=ply+(cur.off||0);$('exLine').textContent=!ex.mv.length?'Playing from here':ex.mv.map((x,i)=>((n0+i)%2===0||i===0?no(n0+i)+' ':'')+x.san).join(' ');
    const v=ex.ev[ex.fens.length-1],who=c.turn()===cur.side?'your':"your opponent's",bm=v?.best&&new Chess(c.fen()).move(v.best,{sloppy:true});
    $('exEv').textContent=c.in_checkmate()?(c.turn()===cur.side?'Checkmate. Stockfish or your opponent wins this one.':'Checkmate. You win!'):c.game_over()?'The game is a draw here.':ex.auto&&c.turn()!==cur.side?'Stockfish is thinking...':v?.err?v.err:v?`It's ${who} move. ${verdict(v)}`:`It's ${who} move. Checking...`;
  }else $('cap').hidden=false;
  $('mTry').setAttribute('aria-pressed',mode==='try');$('mRev').setAttribute('aria-pressed',mode==='rev');$('mExp').setAttribute('aria-pressed',mode==='exp');
  $('key').textContent=mode==='try'?'Next puzzle':'Next key';$('reset').hidden=mode!=='try'||!all.some(k=>done[k]);
  const gl=shown(),gi=gl.indexOf(cur);$('gt').innerHTML=cur?`<strong>vs ${esc(cur.opp)}</strong><span>${result(cur)} ${day(cur.date)}, ${gi+1}/${gl.length}</span>`:games.length?'<span>No games here yet.</span>':'';
  $('fav').disabled=!cur||cur.demo;$('fav').setAttribute('aria-pressed',!!cur&&isFav(cur));$('fav').textContent=cur&&isFav(cur)?'★':'☆';
  $('oi').hidden=!cur;if(cur){const F=family(cur.name),me=cur.mineN,op=cur.oppN,mv=Math.ceil(cur.theory/2);
    $('oi').innerHTML=`<strong>${esc(cur.name)}</strong> <span class="mute">${esc(cur.code)}</span><br>`+(me?`You played: ${esc(me)}. `:'')+(op?`${esc(cur.opp)} played: ${esc(short(op,me&&family(me)===family(op)?family(me):''))}. `:'')+(cur.theory?`Known theory ran through move ${mv}.`:'')}
  $('pg').disabled=gi<1;$('ng').disabled=gi<0||gi>=gl.length-1;$('key').disabled=!nextKey();
  drawOpening();
  drawMoment(pz);drawGuide();if(mode==='exp'&&ex){$('exb').hidden=!ex.mv.length;drawXp(c)}
}
function jump(i){const g=cur;clear();if(g.bad.some(b=>b.ply===i)){ply=i;look=true}else{ply=i+1;look=false}render();if($('board').getBoundingClientRect().top<0)scrollTo(0,0)}
$('tb').onclick=e=>{const b=e.target.closest('button');if(!b)return;const R=rates(cur),l=R.map((x,i)=>x===b.dataset.k&&(cur.mv[i].color===cur.side)===!!b.dataset.me?i:-1).filter(i=>i>=0),n=l.find(i=>i>ply-(look?0:1))??l[0];jump(n)};
let mlFor=null;
function drawMoves(){ // the whole game in one row: tap any move to go there
  const on=mode==='rev'&&!!cur&&!ex&&cur.ev.length>cur.mv.length-1;$('ml').hidden=!on;if(!on)return;const R=rates(cur);
  if(mlFor!==cur){mlFor=cur;$('ml').innerHTML=cur.mv.map((m,i)=>`${i%2?'':`<span>${i/2+1}.</span>`}<button data-i="${i}">${/Brilliant|Great|Inacc|Mistake|Miss|Blunder/.test(R[i])?icon(R[i]):''}${esc(m.san)}</button>`).join('');$('ml').scrollLeft=0}
  const i=look&&ply<cur.mv.length&&cur.bad.some(b=>b.ply===ply)?ply:ply-1;for(const b of $('ml').querySelectorAll('[aria-current]'))b.removeAttribute('aria-current');
  const b=$('ml').querySelector(`[data-i="${i}"]`);if(b){b.setAttribute('aria-current',true);$('ml').scrollLeft=b.offsetLeft-$('ml').clientWidth/2+b.offsetWidth/2}else $('ml').scrollLeft=0}
$('ml').onclick=e=>{const b=e.target.closest('button');if(b)jump(+b.dataset.i)};
let slide=null;const slideTo=to=>slide={to,t:performance.now()};
let lastSay='';
const inLib=f=>{const h=hash(key(f));return ecoPos.has(h)||ecoMid.has(h)};
function live(){ // the opening at the position on the board, and the move that left the library, if any
  if(!cur)return null;
  let fens=cur.fens.slice(0,ply+1),mv=cur.mv.slice(0,ply);
  if(ex){fens=fens.concat(ex.fens.slice(1));mv=mv.concat(ex.mv)}else if(att){fens.push(att.fen);mv.push({...att,color:mv.length%2?'b':'w'})}
  const g={fens,mv,side:cur.side};identify(g);g.off=g.theory<mv.length?g.theory:-1;return g;
}
const brief1=(n,max)=>n.length>max?short(n,family(n)):n; // long names keep the specific half
const fit=(a,b)=>!a||!b||PICKS.get(a).p[0]===PICKS.get(b).p[0]; // can these two openings meet at all?
function playing(g,color){ // the opening to show beside one player
  const own=g.path.filter(p=>g.mv[p.ply].color===color),last=own[own.length-1]?.n,pick=mode==='exp'&&(color==='w'||fit(xp.w,xp.b))?xp[color]:'';
  if(pick){const need=PICKS.get(pick).p.filter((_,i)=>(i%2?'b':'w')===color),did=g.mv.filter(m=>m.color===color).map(m=>m.san);
    if(did.every(m=>need.includes(m))||need.every(m=>did.includes(m)))return last&&under(last,pick)?last:pick}
  if(!last)return'';
  const first=g.path.find(p=>family(p.n)===family(last)); // whoever reached an opening first owns its name; the other side only gets the variation
  return g.mv[first.ply].color===color?last:short(last,family(last))===last?own.map(p=>p.n).filter(n=>g.mv[g.path.find(p=>family(p.n)===family(n)).ply].color===color).pop()||'':short(last,family(last));
}
const offText=g=>`${no(g.off)} ${g.mv[g.off].san}`;
function drawOpening(){
  const g=live();$('ob').hidden=!g;if(!g)return;const st=!g.mv.length;
  $('obn').textContent=st?'Starting position':brief1(g.name,30);$('obs').textContent=st?'':g.off<0?'In book':'Off book: '+offText(g);$('obs').className=g.off<0?'inb':'offb';
  if(mode!=='exp'||!ex)return;
  const kept=focus.some(f=>f.n===g.name&&f.s===xp.side);$('xsave').disabled=st;$('xsave').setAttribute('aria-pressed',kept);$('xsave').textContent=kept?'★ Learning':'☆ Learn';
  $('lstrip').innerHTML=(focus.length?'<span>Learning</span>':'')+focus.map((f,i)=>`<button data-i="${i}" aria-pressed="${f.s===xp.side&&under(st?ex.line?.n||'':g.name,f.n)}">${esc(brief1(f.n,26))}</button>`).join('')+`<button>${focus.length?'See all':'Pick openings to learn'}</button>`;
  $('xsum').innerHTML=st&&ex.line?.p.length?`<b>${esc(brief1(ex.line.n,36))}</b><span>${esc(moves(ex.line.san))}</span>`:`<b>${st?'Starting position':esc(brief1(g.name,36))}</b><span class="${st?'':g.off<0?'inb':'offb'}">${st?'Play a move, or tap to pick openings':g.off<0?'In book. Tap to pick a variation':`Off book: ${g.mv[g.off].color===xp.side?'you':g.mv[g.off].color==='w'?'White':'Black'} played ${esc(offText(g))}`}</span>`;
  variations();now.v=now.l='';if(vix.T.some(t=>under(g.name,t)&&g.name!==t)){now.v=topOf(g.name);if(g.name!==now.v)now.l=g.name}
  const all=varList(),subs=now.v?varList(now.v):[];
  $('xvr').hidden=!vix.v.length;$('xlr').hidden=!subs.length;
  $('xv').textContent=now.v?vName(now.v):`Choose from ${all.length} variations`;$('xl').textContent=now.l?now.l.slice(now.v.length).replace(/^[:,] ?/,''):`Choose from ${subs.length} line${subs.length>1?'s':''}`;
}
function rateTry(A,B,f,m,lib){const s=f.split(' ')[1]==='w'?1:-1;
  if(lib&&inLib(lib)&&win(A.cp*s)-win(B.cp*s)<10)return'Book';
  if(book[cur.side][key(f)]?.[m.san])return'Book';
  if(uciOf(m)===A.best||/#/.test(m.san))return'Best';
  return grade(win(A.cp*s)-win(B.cp*s));
}
const verdict=v=>{const s=cur.side==='w'?1:-1,x=v.cp*s;
  if(v.mate!==null)return x>0?'You have a forced mate.':'Your opponent has a forced mate.';
  const n=(Math.abs(x)/100).toFixed(1);return Math.abs(x)<50?'About even.':x>0?`You're ahead by ${n}.`:`Your opponent is ahead by ${n}.`};
async function score(){
  const mine=ex,i=ex.fens.length-1,f=ex.fens[i];if(ex.ev[i]||new Chess(f).game_over())return;
  let r;try{r=await evalFen(f,14)}catch(err){r={err:err.message}}
  mine.ev[i]=mine.fens[i]===f?r:mine.ev[i];if(ex!==mine)return;
  if(mine.auto&&i===mine.fens.length-1&&mine.fens[i]===f&&f.split(' ')[1]!==cur.side&&r.best)return exMove(r.best);
  draw();if(mode==='exp'&&!r.err)weigh(f);
}
const base=()=>att?{fens:[cur.fens[ply],att.fen],mv:[{san:att.san,from:att.from,to:att.to}],ev:[]}:{fens:[cur.fens[ply]],mv:[],ev:[]};
function exMove(m,re){
  ex??=base();
  const c=new Chess(ex.fens[ex.fens.length-1]),x=c.move(m,{sloppy:true});if(!x)return;
  att=null;sel=null;ex.auto=bot&&!re;if(re||(ex.redo?.length&&ex.redo[ex.redo.length-1]===uciOf(x)))ex.redo.pop();else ex.redo=[];ex.mv.push(x);slideTo(x.to);ex.fens.push(c.fen());ex.ev.length=Math.min(ex.ev.length,ex.fens.length-1);draw();score();lead();
}
const undo=()=>{sel=null;ex.auto=false;if(!ex.mv.length){if(mode!=='exp')clear(1);draw();return}(ex.redo??=[]).push(uciOf(ex.mv[ex.mv.length-1]));ex.mv.pop();ex.fens.pop();ex.ev.length=Math.min(ex.ev.length,ex.fens.length);if(!ex.mv.length&&!bot&&mode!=='exp')clear(1);draw();if(ex)score()};
const back1=()=>{if(ex.guide==='play')ex.guide='';undo();if((bot||ex?.guide==='me')&&ex?.mv.length&&ex.fens[ex.fens.length-1].split(' ')[1]!==cur.side)undo();lead()}; // against Stockfish, step back past its reply too
const reply=()=>{ex.auto=true;const v=ex.ev[ex.fens.length-1];if(v?.best&&ex.fens[ex.fens.length-1].split(' ')[1]!==cur.side)exMove(v.best);else{draw();score()}};
$('exBot').onclick=()=>{if(!ex){bot=true;ex=base();att=null;sel=null;return reply()}bot=!bot;ex.guide='';if(bot)reply();else{ex.auto=false;draw()}};
$('best').onclick=()=>{tip=!$('best').dataset.on;draw()};
$('flip').onclick=()=>{
  if(mode==='exp'){$('xside').value=xp.side==='w'?'b':'w';$('xside').onchange();return} // here you are always at the bottom
  flip=!flip;$('flip').setAttribute('aria-pressed',flip);draw()};
$('exEnd').onclick=()=>{bot=false;if(mode==='exp')return loadLine();clear(1);draw()};
async function tryMove(from,to){
  const g=cur,p=ply,c=new Chess(g.fens[p]),x=c.move({from,to,promotion:'q'});if(!x)return;sel=null;
  const b=g.bad.find(z=>z.ply===p),e=g.ev[p],s=g.side==='w'?1:-1,uci=x.from+x.to+(x.promotion||'');
  const win1=t=>{lastSay=t;att=null;look=true;mark('ok');render()};
  if(uci===e.best||x.san===b.best)return win1(`Yes, ${x.san} is the best move.`);
  if(c.in_checkmate())return win1(`Yes, ${x.san} is checkmate.`);
  const tok=++checking;att={san:x.san,from:x.from,to:x.to,fen:c.fen(),say:`Checking ${x.san}...`,wait:true};draw();
  let r;try{r=x.san===g.mv[p].san?g.ev[p+1]:c.game_over()?{cp:0,mate:null,best:null}:await evalFen(c.fen(),15)}
  catch(err){if(tok===checking){att={...att,wait:false,say:err.message};draw()}return}
  if(tok!==checking)return;
  const d=win(e.cp*s)-win(r.cp*s);
  if(d<=5)return win1(`${x.san} works too. Stockfish likes ${b.best} a bit more.`);
  const rep=r.best&&new Chess(c.fen()).move(r.best,{sloppy:true});
  att={san:x.san,from:x.from,to:x.to,fen:c.fen(),ev:r,reply:rep?r.best:null,wait:false,
    say:(x.san===g.mv[p].san?`That's the move from the game.`:d<b.drop/2?`${x.san} is better than what you played, but there's a stronger move.`:`${x.san} isn't it.`)+(rep?` ${rep.captured?`Your opponent can take your ${({p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen'})[rep.captured]} with`:'Your opponent answers with'} ${rep.san}, the red arrow.`:'')};
  draw();
}
$('board').onclick=ev=>{
  if(!cur||att?.wait)return;
  const r=$('board').getBoundingClientRect(),x=Math.floor((ev.clientX-r.left)/r.width*8),y=Math.floor((ev.clientY-r.top)/r.height*8),f=(cur.side==='b')!==flip;
  if(x<0||x>7||y<0||y>7)return;if(mode==='shr'&&att)clear(1);const q='abcdefgh'[f?7-x:x]+(f?y+1:8-y),c=new Chess(ex?ex.fens[ex.fens.length-1]:att?att.fen:cur.fens[ply]),pc=c.get(q);
  if(sel&&c.moves({square:sel,verbose:true}).some(m=>m.to===q))return mode==='shr'&&!ex&&!cur.found?tryShared(sel,q):open(cur,ply)&&!att&&!ex?tryMove(sel,q):exMove({from:sel,to:q,promotion:'q'});
  sel=pc&&pc.color===c.turn()&&q!==sel?q:null;draw()};
$('again').onclick=()=>{clear(1);draw()};
$('hint').onclick=()=>{hinted=true;draw();$('fb').textContent='Hint: move the piece in the orange square.'};
$('reveal').onclick=()=>{mark('shown');clear();render()};
$('reset').onclick=()=>{done={};savePrefs(true);ver++;cur=shown()[0];ply=stops(cur)[0]?.p??0;clear();render()};
$('pick').onchange=$('ph').onchange=()=>{ver++;const l=shown();cur=l[0]||null;ply=cur?stops(cur)[0]?.p??0:0;clear();render();if(!$('gs').hidden)drawGames()};
const setMode=m=>{setup(false);$('gs').hidden=true;document.querySelector('.main').classList.remove('find');if(mode==='shr'&&cur?.virtual){[cur,ply]=back;bot=false;clearTimeout(shT)}if(first){const f=first;first=null;f()}document.querySelector('.main').classList.toggle('shr',m==='shr');$('moBox').hidden=true;if(m!=='exp')xbox(false);
  if(m!=='exp'&&cur?.virtual){[cur,ply]=back;bot=false}
  mode=m;ver++;clear();document.querySelector('.main').classList.toggle('exp',m==='exp');$('exEnd').textContent=m==='exp'?'Restart':'Done';
  if(m==='exp')return enterXp();
  if(m==='try'&&cur&&!isPz(cur,ply)){const n=stops(cur)[0];if(n)ply=n.p}render()};
$('mTry').onclick=()=>setMode('try');$('mRev').onclick=()=>setMode('rev');$('mExp').onclick=()=>{if(mode!=='exp')setMode('exp');else{setup(false);xbox(false)}};
const nextKey=()=>{if(!cur)return null;const k=stops(cur).find(x=>x.p>spot());if(k)return[cur,k.p];
  for(const g of games.slice(games.indexOf(cur)+1)){if(isHid(g))continue;const f=stops(g)[0];if(f)return[g,f.p]}return null};
function drawGames(){
  const chip=(k,v,t)=>`<button data-f="${k}" data-v="${v}" aria-pressed="${F[k].includes(v)}">${t}</button>`,sp=['bullet','blitz','rapid','daily'].filter(x=>vg().some(g=>speed(g.tc)===x));
  $('gc').innerHTML=chip('r','W','Won')+chip('r','L','Lost')+chip('r','D','Draw')+chip('c','w','White')+chip('c','b','Black')+(sp.length>1?sp.map(x=>chip('s',x,x[0].toUpperCase()+x.slice(1))).join(''):'')+chip('x','fav','★ Favorites')+chip('x','bri','Brilliant');
  const H=games.filter(isHid);if(!H.length)seeHid=false;const l=seeHid?H.filter(found1):vg().filter(fits),act=anyF()||pk()!=='all';
  $('gh').innerHTML=`<span>${seeHid?'Hidden games':l.length===1?'1 game':l.length+' games'}</span>${act?'<button data-a="clear">Clear filters</button>':''}${H.length?`<button data-a="hid">${seeHid?'Back to games':`Hidden (${H.length})`}</button>`:''}`;
  $('gl').innerHTML=l.slice(0,gMax).map(g=>{const i=games.indexOf(g);return`<div class="gr"><button data-i="${i}"${g===cur?' aria-current="true"':''}><span><strong>${isFav(g)?'★ ':''}${esc(g.opp)}</strong><span>${esc(g.name)}</span></span><span class="gd">${result(g)}<span>${day(g.date)}</span></span></button><button data-h="${i}"${isHid(g)?'>Unhide':` aria-label="Hide the game vs ${esc(g.opp)}, ${day(g.date)}" title="Hide">${$('hideG').innerHTML}`}</button></div>`}).join('')+(l.length>gMax?`<button data-more="1">Show more (${l.length-gMax})</button>`:'')||'<p class="mute">Nothing matches. Try fewer words or clear the filters.</p>'}
function gsBox(on){const was=!$('gs').hidden;$('gs').hidden=!on;document.querySelector('.main').classList.toggle('find',on);$('flt').setAttribute('aria-expanded',on);
  if(on){gMax=40;seeHid=false;drawGames();return scrollTo(0,0)}
  if(was){ver++;if(!shown().length){noF();$('pick').value='all';$('ph').value=''}home();scrollTo(0,0)}}
$('flt').onclick=()=>gsBox($('gs').hidden);$('gt').onclick=()=>gsBox(true);$('gsDone').onclick=()=>gsBox(false);
const wide=()=>{if(pk()==='focus')$('pick').value='all'}; // a search covers every game, not only the openings being learned
$('gq').oninput=()=>{wide();F.q=$('gq').value;gMax=40;ver++;drawGames()};$('gq').onkeydown=e=>{if(e.key==='Enter')$('gq').blur()};
$('gc').onclick=e=>{const b=e.target.closest('button');if(!b)return;wide();const a=F[b.dataset.f],v=b.dataset.v;a.includes(v)?a.splice(a.indexOf(v),1):a.push(v);gMax=40;ver++;drawGames()};
$('gh').onclick=e=>{const a=e.target.closest('button')?.dataset.a;if(a==='clear'){noF();$('pick').value='all';$('ph').value='';ver++}else if(a==='hid')seeHid=!seeHid;if(a)drawGames()};
$('gl').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.more){gMax+=40;return drawGames()}
  if(b.dataset.h)return hideGame(games[b.dataset.h]);const g=games[b.dataset.i];if(isHid(g))return;
  ver++;cur=g;ply=stops(g)[0]?.p??0;clear();if(mode==='try'&&!stops(g).length){setMode('rev');return scrollTo(0,0)}gsBox(false)};
let hidT=0,lastHid=null;
function hideGame(g){ // hide a game, or bring it back
  if(!g||g.demo)return;const k=gid(g),on=!hid.has(k),at=shown().indexOf(g);on?hid.add(k):hid.delete(k);hver++;ver++;savePrefs(true);fillPickers();
  if(on&&g===cur){const l=shown();cur=l[Math.min(Math.max(at,0),l.length-1)]||null;ply=cur?stops(cur)[0]?.p??0:0;clear()}
  else if(!cur){cur=shown()[0]||null;ply=cur?stops(cur)[0]?.p??0:0}
  lastHid=on?g:null;clearTimeout(hidT);$('hidMsg').hidden=!on;if(on){$('hidMsg').innerHTML=`<span>Hidden: vs ${esc(g.opp)}, ${day(g.date)}</span><button>Undo</button>`;hidT=setTimeout(()=>$('hidMsg').hidden=true,8000)}
  render();if(!$('gs').hidden)drawGames()}
$('hidMsg').onclick=e=>{if(!e.target.closest('button')||!lastHid)return;const g=lastHid;hideGame(g);if($('gs').hidden){ver++;cur=g;ply=stops(g)[0]?.p??0;clear();render()}};
$('hideG').onclick=()=>hideGame(cur);
const toGame=d=>{const l=shown(),g=l[l.indexOf(cur)+d];if(g){cur=g;ply=stops(g)[0]?.p??0;clear();render()}};
$('pg').onclick=()=>toGame(-1);$('ng').onclick=()=>toGame(1);
$('key').onclick=()=>{const n=nextKey();if(n){[cur,ply]=n;clear();render()}};
$('all').onclick=()=>{every=!every;ver++;$('all').setAttribute('aria-pressed',every);$('all').textContent=every?'Key ones only':'Show all';render()};
const step=d=>{if(!cur)return;
  if(ex){if(d<0)back1();else if(ex.redo?.length)exMove(ex.redo[ex.redo.length-1],true);return}
  if(att){if(att.wait)return;if(d<0){clear(1);draw()}else if(att.reply)exMove(att.reply);return}
  ply=Math.max(0,Math.min(cur.mv.length,ply+d));clear();look=false;if(d>0&&ply)slideTo(cur.mv[ply-1].to);render()};
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
document.addEventListener('keydown',e=>{if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;if(e.key==='ArrowLeft')step(-1);if(e.key==='ArrowRight')step(1)});
$('list').onclick=e=>{const b=e.target.closest('.m');if(!b)return;cur=games[b.dataset.g];ply=+b.dataset.p;clear();render();if(innerWidth<800)$('board').scrollIntoView({block:'start'})};
$('f').onsubmit=e=>{e.preventDefault();const u=$('user').value.trim();try{localStorage.chessUser=u}catch{}start(id=>pull(u,id))};
$('paste').onclick=()=>{const u=$('user').value.trim();if(!u){say('Enter your username first, so I know which side is you.');$('user').focus();return}
  try{localStorage.chessUser=u}catch{}
  const tc=p=>speed(p.match(/\[TimeControl "([^"]*)"/)?.[1]);
  start(async()=>{const out=[];for(const p of $('pgn').value.split(/\n(?=\s*\[Event )/).map(p=>[(p.match(/\[UTCDate "([^"]*)/)?.[1]||'')+(p.match(/\[UTCTime "([^"]*)/)?.[1]||''),p]).sort((a,b)=>a[0]<b[0]?1:a[0]>b[0]?-1:0).map(x=>x[1])){if($('tc').value!=='all'&&tc(p)!==$('tc').value)continue;const g=parse(p,u);if(g&&want(g))out.push(g);if(out.length>=+$('n').value)break}return out})};
$('file').onchange=async e=>{const f=e.target.files[0];if(!f)return;const t=await f.text();e.target.value='';
  if(t.trimStart().startsWith('{')){try{const d=JSON.parse(t);if(!d.schoolmate||!Array.isArray(d.games))throw 0;const user=String(d.user||'').toLowerCase();if(user!==owner||games.some(g=>g.demo)){games=[];cur=null}
      run++;owner=user;$('user').value=d.user;try{localStorage.chessUser=d.user}catch{}
      for(const g of d.games.map(restore))if(!games.some(x=>same(x,g)))games.push(g);newest();ver++;fillPickers();drawFocus();if(!cur){cur=shown()[0];ply=stops(cur)[0]?.p??0}idle();render();keep();setup(false);say(games.length+' games loaded from your backup.')}catch{say("That file isn't a Schoolmate backup.")}return}
  const u=$('user').value.trim();if(!u){say('Enter your username first, so I know which side is you.');return}
  try{localStorage.chessUser=u}catch{}
  const known=u.toLowerCase()===owner?games.filter(g=>!g.demo):[],all=t.split(/\n(?=\s*\[Event )/).map(p=>parse(p,u)).filter(Boolean).sort((a,b)=>a.t<b.t?1:-1),add=all.filter(g=>!known.some(x=>same(x,g))).slice(0,known.length?50:+$('n').value);
  let ckd=0;for(const g of all){const k=known.find(x=>same(x,g));if(k&&!k.ck&&g.ck){k.ck=g.ck;k.tc=g.tc;ckd++}}if(ckd){keep();draw()}
  if(!all.length){say('No games by '+u+' in that file.');return}if(!add.length){setup(false);say("You're up to date. Every game in that file is already loaded.");return}
  start(async()=>add)};
$('seeNew').onclick=()=>{const g=fresh.sort((a,b)=>a.t<b.t?1:-1)[0];$('seeNew').hidden=true;$('sw').classList.remove('on');setup(false);if(!g)return;
  if(mode!=='rev')setMode('rev');$('pick').value='all';$('ph').value='';noF();ver++;cur=g;ply=stops(g)[0]?.p??0;clear();render();scrollTo(0,0)};
// games loaded before clocks were kept: fetch their months once and add the times
const filled=new Set(),addClocks=(g,pgn,tc)=>{const ck=clocks(pgn);g.tc=tc||g.tc||'';if(ck.length!==g.mv.length||!g.tc||speed(g.tc)==='daily')return false;g.ck=ck;return true};
async function fillClocks(user){
  try{
    const old=()=>games.filter(g=>!g.demo&&!g.ck&&g.link&&speed(g.tc)!=='daily');let n=0;
    for(const m of[...new Set(old().map(g=>g.date.slice(0,7)))].slice(0,12)){if(filled.has(m)||!/^\d{4}-\d\d$/.test(m))continue;filled.add(m);
      const by=new Map((await api(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/${m.replace('-','/')}`,true)).games.filter(x=>x.pgn).map(x=>[x.pgn.match(/\[Link "([^"]*)/)?.[1],x]));
      for(const g of old()){const x=by.get(g.link);if(x&&addClocks(g,x.pgn,x.time_control))n++}}
    if(n){keep();ver++;draw()}
  }catch{}}
// newest games: finds everything played since the last one loaded
let checked=0;
async function latest(auto){
  const user=$('user').value.trim();if(running||(auto&&(!user||Date.now()-checked<45000)))return;
  if(!user){setup(true);say('Enter your chess.com username first.');$('user').focus();return}
  try{localStorage.chessUser=user}catch{}
  checked=Date.now();running=true;if(!auto)say('Checking chess.com for new games...');
  try{
    const{archives=[]}=await api('https://api.chess.com/pub/player/'+encodeURIComponent(user.toLowerCase())+'/games/archives',auto),out=[],mine=user.toLowerCase()===owner?games.filter(g=>!g.demo):[];
    const last=mine.reduce((t,g)=>g.t>t?g.t:t,'').replace(/-/g,'.');let more=true;
    for(const a of archives.reverse().slice(0,3)){if(!more||out.length>=25)break;
      for(const x of(await api(a,auto)).games.reverse()){if(x.rules!=='chess'||!x.pgn)continue;const g=parse(x.pgn,user);if(!g)continue;
        if(g.t.replace(/-/g,'.')<=last||mine.some(y=>same(y,g))){more=false;break}out.push(g);if(out.length>=(last?25:10))break}}
    running=false;
    if(!out.length){fillClocks(user);if(!auto)say("You're up to date. No new games since your last one.");return}
    await start(async()=>out,false,auto);fillClocks(user);
  }catch(e){running=false;if(!auto)say(e.message)}
}
for(const b of document.querySelectorAll('.latest'))b.onclick=()=>latest();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)latest(true)});
$('stop').onclick=()=>{run++;idle();say('Stopped.')};
$('sum').onclick=e=>{const b=e.target.closest('.link');if(b){$('pick').value=b.dataset.k;$('pick').onchange()}};
$('opp').onclick=e=>{const b=e.target.closest('.link');if(!b)return;const n=b.dataset.n.split(',')[0],me=b.dataset.s;xp={w:'',b:'',side:me};xp[me==='w'?'b':'w']=PICKS.has(n)?n:family(n);savePrefs(true);setMode('exp');document.querySelector('.tabs').scrollIntoView({block:'start'})};
$('fav').onclick=()=>{if(!cur)return;const k=gid(cur);favs.has(k)?favs.delete(k):favs.add(k);savePrefs(true);fillPickers();if(pk()==='fav')home();else render()};
function home(){ver++;if(!cur||!shown().includes(cur)){cur=shown()[0]||null;ply=cur?stops(cur)[0]?.p??0:0;clear()}render()};
$('copy').onclick=async()=>{
  const t='These are mistakes from my own chess games, found by Stockfish 10 at depth 17. For each one, explain in plain English why my move was wrong and what idea the better move has. Then tell me the patterns you see for each opening and what to study first. Evals are from White\'s side.\n\n'+vg().map(g=>`${g.name}, I was ${g.side==='w'?'White':'Black'}, result ${g.res}\nMoves: ${g.mv.map((m,i)=>(i%2?'':i/2+1+'. ')+m.san).join(' ')}\n`+(g.bad.map(b=>`- ${b.kind} ${no(b.ply)} ${g.mv[b.ply].san}, better ${b.best}, eval ${show(g.ev[b.ply])} to ${show(g.ev[b.ply+1])}, position ${g.fens[b.ply]}`).join('\n')||'- no big mistakes')).join('\n\n');
  let ok=true;try{await navigator.clipboard.writeText(t)}catch{const a=document.createElement('textarea');a.value=t;document.body.append(a);a.select();ok=document.execCommand('copy');a.remove()}
  $('copy').textContent=ok?'Copied':'Copy failed';setTimeout(()=>$('copy').textContent='Copy for AI',1800)};
// preferences: openings, lines, favorites and puzzle progress
let cloud=null,touched=false,timer=0;
const prefs=()=>({xp,focus,moms,hid:[...hid],favs:[...favs],done,lines:$('lines').value});
function savePrefs(own){if(own)touched=true;try{localStorage.schoolmate=JSON.stringify(prefs())}catch{}
  if(cloud){clearTimeout(timer);timer=setTimeout(()=>cloud.set({json:JSON.stringify(prefs())}).catch(()=>{}),600)}}
function adopt(p){if(!p)return;if(p.xp&&/^[wb]$/.test(p.xp.side)&&!cur?.virtual)xp={w:PICKS.has(p.xp.w)?p.xp.w:'',b:PICKS.has(p.xp.b)?p.xp.b:'',v:String(p.xp.v||''),l:String(p.xp.l||''),side:p.xp.side};if(Array.isArray(p.focus))focus=p.focus.filter(f=>f?.n&&/^[wb]$/.test(f.s));if(typeof p.lines==='string')$('lines').value=p.lines;favs=new Set([...favs,...(p.favs||[])]);if(Array.isArray(p.hid)){hid=new Set(p.hid.filter(x=>typeof x==='string'));hver++}if(Array.isArray(p.moms))for(const m of p.moms)if(readMoment(m?.d)&&!moms.some(x=>x.id===m.id))moms.push(m);done={...p.done,...done}}
function refresh(){loadBook();games.forEach(regroup);ver++;fillPickers();drawFocus();if(cur?.virtual){back=[shown()[0]||null,0];return draw()}if(!cur||!shown().includes(cur)){cur=shown()[0]||null;ply=cur?stops(cur)[0]?.p??0:0;clear()}render()}
// openings being studied
const POPULAR=['Vienna Game','Italian Game','Ruy Lopez',"King's Gambit",'Scotch Game','London System',"Queen's Gambit Declined",'Sicilian Defense','Sicilian Defense: Najdorf Variation','French Defense','Caro-Kann Defense','Scandinavian Defense',"King's Indian Defense",'Grünfeld Defense','Nimzo-Indian Defense','Dutch Defense','Slav Defense','Benoni Defense','English Opening'];
const PICKS=(()=>{const m=new Map();for(const o of ECO){for(const n of new Set([family(o.n),o.n.split(',')[0]])){const x=m.get(n);if(!x||(o.n===n&&!x.own)||(x.own===(o.n===n)&&o.p.length<x.p.length))m.set(n,{n,p:o.p,own:o.n===n})}}return m})();
const plain=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/ +/g,' ').trim();
const LOOK=[...PICKS.values()].map(x=>({...x,k:plain(x.n)}));
const moves=p=>p.map((m,i)=>(i%2?'':i/2+1+'. ')+m).join(' ');
function drawFocus(){
  $('learn').innerHTML=focus.map((f,i)=>{const a=vg().filter(g=>!g.demo&&onFocus(g,f)),n=a.reduce((t,g)=>t+g.bad.length,0),p=(PICKS.get(f.n)||ECO.find(o=>o.n===f.n))?.p||[];
    return`<div class="lr"><button class="lo" data-i="${i}"><strong>${esc(f.n)}</strong><span>As ${f.s==='w'?'White':'Black'}: ${esc(moves(p))}</span><span>${a.length?`<b class="nw">${wdl(a)}</b>, ${pct(a)} score`:'No games yet'}</span></button><div><button data-i="${i}" data-a="go">Explore</button><button data-i="${i}" data-a="pr"${n?'':' disabled'}>Train${n?` (${n})`:''}</button><button data-i="${i}" data-a="rm" aria-label="Remove ${esc(f.n)}">✕</button></div></div>`}).join('')||'<p class="mute">Nothing saved yet. Add an opening below, or tap ☆ Learn above the board while you explore.</p>';
  const q=plain($('find').value),n=new Map();for(const g of vg())if(!g.demo){const k=family(g.name)+'|'+g.side;n.set(k,(n.get(k)||0)+1)}
  let list,head;
  if(q){const w=q.split(' ');list=LOOK.filter(x=>w.every(t=>x.k.includes(t))).sort((a,b)=>!a.k.startsWith(q)-!b.k.startsWith(q)||!a.own-!b.own||a.p.length-b.p.length||a.n.length-b.n.length).slice(0,30);head=list.length?'':'No opening by that name.'}
  else if(n.size){list=[...n].sort((a,b)=>b[1]-a[1]).map(x=>x[0].slice(0,-2)).filter((x,i,a)=>a.indexOf(x)===i&&PICKS.has(x)).slice(0,10).map(x=>PICKS.get(x));head='What you play most'}
  else{list=POPULAR.filter(x=>PICKS.has(x)).map(x=>PICKS.get(x));head='Popular openings'}
  $('found').innerHTML=(head?`<p>${head}</p>`:'')+list.map(x=>`<div class="op"><div><strong>${esc(x.n)}</strong><br><span>${esc(moves(x.p))}</span></div>${['w','b'].map(c=>{const on=focus.some(f=>f.n===x.n&&f.s===c),k=vg().reduce((t,g)=>t+(!g.demo&&onFocus(g,{n:x.n,s:c})),0);return`<button type="button" data-n="${esc(x.n)}" data-s="${c}" aria-pressed="${on}">${c==='w'?'White':'Black'}${k?` (${k})`:''}</button>`}).join('')}</div>`).join('');
}
$('find').oninput=drawFocus;
const setFocus=f=>{const had=focus.length;focus=f;savePrefs(true);refresh();if(f.length&&!had){$('pick').value='focus';$('pick').onchange()}};
$('found').onclick=e=>{const b=e.target.closest('button');if(!b)return;const{n,s}=b.dataset,on=focus.some(f=>f.n===n&&f.s===s);setFocus(on?focus.filter(f=>!(f.n===n&&f.s===s)):[...focus,{n,s}])};
$('learn').onclick=e=>{const b=e.target.closest('button');if(!b)return;const f=focus[b.dataset.i],a=b.dataset.a;if(a==='rm')setFocus(focus.filter(x=>x!==f));else if(a==='pr')practice(`f:${f.n}|${f.s}`);else openFocus(f)};
// explorer: one opening for each side, played against each other
let xp={w:'',b:'',side:'w'},back=[null,0],xopen='',xix=null;
function meet(w,b){ // White's moves from one opening and Black's from the other, for as long as they fit together
  const W=PICKS.get(w)?.p,B=PICKS.get(b)?.p,c=new Chess(),fens=[c.fen()],mv=[],san=[];
  for(let i=0;i<30;i++){const own=i%2?B:W,other=i%2?W:B;
    const k=own?.[i]||(other&&san.every((x,j)=>x===other[j])?other[i]:null),m=k&&c.move(k,{sloppy:true});if(!m)break;mv.push(m);san.push(k);fens.push(c.fen())}
  return{fens,mv,ev:[]};
}
// variations: which named lines can still be reached from a position, and the moves that get there
const NODE=[...ecoPos.keys(),...ecoMid],NODEIX=new Map(NODE.map((h,i)=>[h,i])),NEXT=ECO_NEXT.split(' '),START=NODE.length;
function reach(fen){const h=hash(key(fen)),s=h===hash(key(new Chess().fen()))?START:NODEIX.get(h),out=new Map();if(s===undefined)return out;
  const from=new Map([[s,null]]),q=[s];
  for(let i=0;i<q.length;i++)for(const e of NEXT[q[i]]?NEXT[q[i]].split(','):[]){const j=parseInt(e.slice(4),36);if(!from.has(j)){from.set(j,[q[i],e.slice(0,4)]);q.push(j)}}
  for(const i of q){const x=ecoPos.get(NODE[i]);if(x===undefined||out.has(ECO[x].n))continue;const p=[];for(let j=i;from.get(j);j=from.get(j)[0])p.unshift(from.get(j)[1]);out.set(ECO[x].n,p)}
  return out}
let vix=null;const now={v:'',l:''},memo=new Map(); // now: the variation on the board, which follows every move
function variations(){ // {name, path, fits} for every named variation of the chosen openings
  const k=xp.w+'|'+xp.b;if(vix?.k===k)return vix.v;
  const m=meet(xp.w,xp.b),g=nameOf(m),picks=[xp.w,xp.b].filter(Boolean),got=picks.filter(n=>g.path.some(p=>under(p.n,n))),T=got.length?got:picks;
  const here=reach(m.fens[m.fens.length-1]),v=[],lead=m.mv.map(uciOf);
  if(T.length)for(const o of ECO){if(!T.some(t=>under(o.n,t)&&o.n!==t))continue;const own=m.mv.every((x,i)=>x.san===o.p[i]),f=own||here.has(o.n);v.push({n:o.n,fits:f,p:own||!f?o.p:[...lead,...here.get(o.n)]})}
  vix={k,T,v,other:picks.find(n=>!T.includes(n))||''};return v}
const topOf=n=>{const t=vix.T.filter(t=>under(n,t)).sort((a,b)=>b.length-a.length)[0];return t.includes(':')?n:n.split(',')[0]};
function varList(parent=''){ // top level variations, or the lines inside one
  const mk=[xp.w,xp.b,xp.side,games.length,hver,parent].join('|');if(memo.has(mk))return memo.get(mk);
  const by=new Map();for(const x of variations()){const t=parent?x.n:topOf(x.n);if(parent&&(x.n===parent||!under(x.n,parent)))continue;
    const y=by.get(t);if(!y)by.set(t,{...x,n:t,own:x.n===t,size:1});else{y.size++;if((x.fits&&!y.fits)||(x.fits===y.fits&&((x.n===t&&!y.own)||(y.own===(x.n===t)&&x.p.length<y.p.length))))Object.assign(y,{p:x.p,fits:x.fits,own:x.n===t})}}
  const L=[...by.values()];for(const x of L)x.g=vg().filter(g=>!g.demo&&g.side===xp.side&&g.path.some(p=>under(p.n,x.n)));
  memo.set(mk,L);return L.sort((a,b)=>b.fits-a.fits||b.g.length-a.g.length||b.size-a.size||a.p.length-b.p.length)}
const sans=p=>{const c=new Chess();return p.map(u=>c.move(u,{sloppy:true})?.san).filter(Boolean)};
const vName=n=>{const t=vix.T.filter(t=>under(n,t)).sort((a,b)=>b.length-a.length)[0];return n.slice(t.length).replace(/^[:,] ?/,'')};
function playPath(p){const c=new Chess(),fens=[c.fen()],mv=[];for(const u of p){const m=c.move(u,{sloppy:true});if(!m)break;mv.push(m);fens.push(c.fen())}return{fens,mv,ev:[]}}
function varRows(){variations();const top=xp.v&&varList().find(x=>x.n===xp.v);if(!top)xp.v=xp.l='';
  const subs=xp.v?varList(xp.v):[];if(xp.l&&!subs.some(x=>x.n===xp.l))xp.l='';
  return xp.l?subs.find(x=>x.n===xp.l):top}
const nameOf=x=>{const g={fens:x.fens,mv:x.mv,side:xp.side};identify(g);return g};
function loadLine(){bot=false;sel=att=null;checking++;const pickd=varRows();const all=pickd?playPath(pickd.p):meet(xp.w,xp.b),g=nameOf(all),p=all.mv.map(uciOf);
  ex={fens:[all.fens[0]],mv:[],ev:[],redo:[...p].reverse(),line:{n:g.name,p,san:all.mv.map(m=>m.san)},guide:''}; // start from move one, with the line ready to play
  const got=n=>!n||g.path.some(p=>under(p.n,n)),t=[];
  if(pickd){if(!pickd.fits&&vix.other)t.push(`${vix.other===xp.w?'White':'Black'} has to play different moves from the ${vix.other} to get here.`)}
  else if(!fit(xp.w,xp.b))t.push(`The ${xp.b} only happens after 1. ${PICKS.get(xp.b).p[0]}, so it can't meet the ${xp.w}. Pick another defense to see a real matchup.`);
  else if(xp.w&&xp.b&&!(got(xp.w)&&got(xp.b)))t.push('This matchup has no single name of its own, so the bar above shows the closest one.');
  if(!pickd&&xp.w){const did=all.mv.filter(m=>m.color==='w').map(m=>m.san),left=PICKS.get(xp.w).p.filter((m,i)=>i%2===0&&!did.includes(m));if(left.length&&fit(xp.w,xp.b))t.push(`White still has ${left.join(', ')} to play for the ${xp.w}.`)}
  $('xnote').textContent=t.join(' ');draw();score()}
function enterXp(){flip=false;$('flip').setAttribute('aria-pressed',false);back=[cur,ply];ply=0;const st=new Chess().fen();
  cur={virtual:true,mv:[],fens:[st],ev:[{cp:40,mate:null,best:'e2e4',pv:''}],bad:[],bri:[],path:[],side:xp.side,opp:xp.side==='w'?'Black':'White',name:'',code:'',date:'',res:'?',theory:0,dev:null};
  $('xside').value=xp.side;placeXp();$('xw').textContent=xp.w||'Anything';$('xb').textContent=xp.b||'Anything';openX('');loadLine()}
// moments: save a position from a game, or send it to someone as a link
let moms=[],first=null,shT=0,allBri=false;
const HOME=location.origin+location.pathname;
const pack=o=>btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unpack=t=>{try{return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))))}catch{return null}};
function readMoment(o){ // links can come from anyone, so everything is checked before use
  if(!o||typeof o!=='object'||typeof o.f!=='string'||!new Chess().validate_fen(o.f).valid)return null;
  const c=new Chess(o.f),m=[];if(!c.moves().length)return null;for(const u of Array.isArray(o.m)?o.m.slice(0,8):[]){if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)||!c.move(u,{sloppy:true}))break;m.push(u)}
  const e=Array.isArray(o.e)&&Number.isFinite(o.e[0])?[o.e[0],Number.isFinite(o.e[1])?o.e[1]:null]:null;
  return{f:o.f,m,e,k:Object.hasOwn(RT,o.k)?o.k:'',w:['me','opp','miss'].includes(o.w)?o.w:'',u:typeof o.u==='string'?o.u.slice(0,30):'',t:typeof o.t==='string'?o.t.slice(0,120):'',p:o.p?1:0}}
function momentNow(){ // what's on the board right now, ready to save or send
  if(!cur||(mode==='shr'&&!cur.sh))return null;const u=$('user').value.trim();
  if(mode==='shr')return{id:'s'+hash(cur.sh.f),d:{...cur.sh}};
  if(ex){const i=ex.fens.length-1,f=ex.fens[i],e=ex.ev[i];if(!i||new Chess(f).game_over())return null;return{id:'x'+hash(f),d:{f,m:(e?.pv||e?.best||'').split(' ').filter(Boolean).slice(0,5),e:e&&!e.err?[e.cp,e.mate]:null,k:'',w:'',u}}}
  if(cur.demo||cur.virtual)return null;const i=look?ply:ply-1,m=cur.mv[i],e=cur.ev[i];if(!m||!e)return null;
  const k=rates(cur)[i],bad=/Inacc|Mistake|Miss|Blunder/.test(k),me=m.color===cur.side;
  return{id:id(cur,i),g:gid(cur),p:i,n:`${k}: ${no(i)} ${m.san}`,o:cur.opp,day:cur.date,k,d:{f:cur.fens[i],m:bad?(e.pv||e.best||'').split(' ').filter(Boolean).slice(0,5):cur.mv.slice(i,i+5).map(uciOf),e:[e.cp,e.mate],k:bad?'':k,w:bad?(me?'miss':''):me?'me':'opp',u}}}
const hlRow=(x,saved)=>`<div class="hr"><button data-id="${esc(x.id)}">${x.k?icon(x.k):''}<span><strong>${esc(x.n||'Saved position')}</strong><span>${x.o?`vs ${esc(x.o)}, ${day(x.day)}`:x.d.u&&x.id[0]==='s'?`From ${esc(x.d.u)}`:'From the board'}</span></span></button>${saved?`<button data-rm="${esc(x.id)}" aria-label="Remove from highlights">✕</button>`:''}</div>`;
const brilliants=()=>vg().filter(g=>!g.demo).flatMap(g=>g.bri.map(i=>({id:id(g,i),g:gid(g),p:i,k:'Brilliant',n:`Brilliant: ${no(i)} ${g.mv[i].san}`,o:g.opp,day:g.date}))).filter(x=>!moms.some(m=>m.id===x.id));
function drawMoment(pz){
  const x=pz||(mode==='shr'&&!cur?.found)?null:momentNow(),on=!!x&&moms.some(m=>m.id===x.id);
  $('moRow').hidden=!cur||cur.demo||pz||mode==='shr';$('hideG').hidden=mode!=='rev';$('flt').classList.toggle('lit',anyF()||pk()!=='all'||!!ph());$('moSave').disabled=$('moShare').disabled=!x;$('moSave').setAttribute('aria-pressed',on);$('moSave').textContent=on?'★ Saved':'☆ Save';if(!x)$('moBox').hidden=true;
  $('moShare').setAttribute('aria-expanded',!$('moBox').hidden);
  $('hl').hidden=mode!=='rev';if(mode==='rev'){const B=brilliants(),h='<h2>My highlights</h2>'+(moms.map(m=>hlRow(m,true)).join('')||'<p class="mute">Nothing saved yet. Tap ☆ Save under the board when you see one you like.</p>')+(B.length?'<h3>Brilliant moves in your games</h3>'+B.slice(0,allBri?200:5).map(b=>hlRow(b)).join('')+(B.length>5&&!allBri?`<button data-all="1">Show all ${B.length}</button>`:''):'');
    if($('hl').dataset.h!==h){$('hl').dataset.h=h;$('hl').innerHTML=h}}
  $('shp').hidden=$('shHome').hidden=mode!=='shr';if(mode==='shr'&&cur?.sh)drawShared()}
$('moSave').onclick=()=>{const x=momentNow();if(!x)return;moms=moms.some(m=>m.id===x.id)?moms.filter(m=>m.id!==x.id):[x,...moms].slice(0,200);savePrefs(true);draw()};
$('moShare').onclick=()=>{$('moBox').hidden=!$('moBox').hidden;$('moOut').textContent='';$('moShare').setAttribute('aria-expanded',!$('moBox').hidden)};
$('moList').onclick=()=>{if(mode!=='rev')setMode('rev');$('hl').scrollIntoView({block:'start'})};
$('moBox').onclick=async e=>{const b=e.target.closest('button');if(!b)return;const x=momentNow();if(!x)return;
  const t=$('moMsg').value.trim(),p=+b.dataset.s,url=HOME+'#p='+pack({...x.d,t,p}),text=t||(p?'Can you find the move?':'Check out this move');
  if(navigator.share&&HOME===location.origin+location.pathname)try{await navigator.share({title:'Schoolmate',text,url});return}catch(err){if(err.name==='AbortError')return}
  let ok=true;try{await navigator.clipboard.writeText(url)}catch{const a=document.createElement('textarea');a.value=url;document.body.append(a);a.select();ok=document.execCommand('copy');a.remove()}
  $('moOut').textContent=ok?'Link copied. Paste it to a friend.':'Copy this link: '+url};
$('hl').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.all){allBri=true;return draw()}
  if(b.dataset.rm){moms=moms.filter(m=>m.id!==b.dataset.rm);savePrefs(true);return draw()}
  const x=[...moms,...brilliants()].find(m=>m.id===b.dataset.id),g=x&&games.find(g=>x.g&&gid(g)===x.g);if(!x)return;
  if(g){$('pick').value='all';$('ph').value='';noF();ver++;cur=g;jump(x.p);scrollTo(0,0)}else openShared(x.d)};
// a moment someone sent
function openShared(o){const d=readMoment(o);if(!d)return false;
  if(mode==='shr')setMode('rev');const f=d.f.split(' '),keepB=[cur,ply];setMode('shr');back=keepB;flip=false;tip=null;ply=0;
  cur={virtual:true,sh:d,mv:[],fens:[d.f],ev:[d.e?{cp:d.e[0],mate:d.e[1],best:d.m[0]||'',pv:d.m.join(' ')}:undefined],bad:[],bri:[],path:[],side:f[1],opp:f[1]==='w'?'Black':'White',name:'',code:'',date:'',res:'?',theory:0,dev:null,off:(+f[5]-1)*2+(f[1]==='b'?1:0),found:false};
  const me=cur;if(!cur.ev[0]||!d.m.length)evalFen(d.f,15).then(r=>{me.ev[0]=r;if(!d.m.length&&r.best)d.m=[r.best];if(cur===me)draw()}).catch(()=>{});
  draw();scrollTo(0,0);return true}
function drawShared(){const d=cur.sh,u=d.u||'A friend',side=cur.side==='w'?'White':'Black',what={Brilliant:'a brilliant move',Great:'a great move'}[d.k]||'this';
  $('pz').hidden=$('cap').hidden=$('note').hidden=$('oi').hidden=true;$('tally').hidden=true;$('ob').hidden=true;$('exb').hidden=!ex||!!cur.show;$('key').hidden=true;$('best').hidden=!cur.found;if(!cur.found)$('bestT').hidden=true;$('exBot').hidden=!cur.found;
  const intro=d.w==='me'?`${u} played ${what} here as ${side}.`:d.w==='opp'?`${u}'s opponent played ${what} here as ${side}.`:d.w==='miss'?`${u} missed the best move here as ${side}.`:`${u} sent you this position. ${side} to move.`;
  let t,bs;
  if(cur.show){t='Watch the board.';bs=[]}
  else if(att){t=att.say;bs=att.wait?[]:[['again','Try again'],['show','Show me']]}
  else if(cur.found==='you'){t='You found it!';bs=[['show','See how it went'],['over','Start over']]}
  else if(cur.found){t='That was the move. Tap Auto to play on against Stockfish.';bs=[['show','Watch again'],['over','Try it yourself']]}
  else if(d.p||cur.tryit){t='Can you find it? Tap a piece, then a square.';bs=[['show','Show me']]}
  else{t='Hit play to see it, or try to find it first.';bs=[['show','Play'],['try','Let me try']]}
  const h=`<p><strong>${esc(intro)}</strong>${d.t?`<span class="say">“${esc(d.t)}”</span>`:''}<span role="status">${esc(t)}</span></p><div>${bs.map(([k,x])=>`<button data-h="${k}">${x}</button>`).join('')}</div>`;
  if($('shp').dataset.h!==h){$('shp').dataset.h=h;$('shp').innerHTML=h}}
$('shHome').onclick=()=>{try{history.replaceState(null,'',location.pathname)}catch{}setMode('try')};
$('shp').onclick=e=>{const k=e.target.closest('button')?.dataset.h;if(!k)return;scrollTo(0,0);
  if(k==='again'){clear(1);return draw()}
  if(k==='try'||k==='over'){cur.found=false;cur.tryit=true;bot=false;clear();return draw()}
  if(k==='show'){const me=cur;clear();bot=false;cur.show=true;cur.found='shown';ex=base();draw();score();let i=0;const go=()=>{if(cur!==me||!ex)return;if(i>=me.sh.m.length){me.show=false;return draw()}exMove(me.sh.m[i++]);shT=setTimeout(go,1000)};shT=setTimeout(go,500)}};
async function tryShared(from,to){
  const g=cur,c=new Chess(g.fens[0]),x=c.move({from,to,promotion:'q'});sel=null;if(!x)return;const u=uciOf(x),s=g.side==='w'?1:-1;
  if(u===g.sh.m[0]||c.in_checkmate()){g.found='you';ex=base();return exMove(u)}
  const tok=++checking;att={san:x.san,from:x.from,to:x.to,fen:c.fen(),say:`Checking ${x.san}...`,wait:true};slideTo(x.to);draw();
  let r;try{r=c.game_over()?{cp:0,mate:null,best:null}:await evalFen(c.fen(),14)}catch(err){if(tok===checking){att={...att,wait:false,say:err.message};draw()}return}
  if(tok!==checking||cur!==g)return;const A=g.ev[0],near=A&&win(A.cp*s)-win(r.cp*s)<=5,rep=r.best&&new Chess(c.fen()).move(r.best,{sloppy:true});
  att={...att,ev:r,wait:false,say:near?`${x.san} is strong too, but it's not the move. Keep looking.`:`${x.san} isn't it.`+(rep?` ${s>0?'Black':'White'} would reply ${rep.san}.`:'')};draw()}
// guided lines: learn an opening by playing it
let leadT=0;
const onLine=()=>ex.mv.every((m,i)=>uciOf(m)===ex.line.p[i]),mine=()=>ex.fens[ex.fens.length-1].split(' ')[1]===xp.side;
const gmOn=()=>mode==='exp'&&ex?.guide==='me'&&onLine()&&ex.mv.length<ex.line.p.length&&mine();
const guideMove=()=>gmOn()?new Chess(ex.fens[ex.fens.length-1]).move(ex.line.p[ex.mv.length],{sloppy:true}):null;
function lead(){ // play the next move of the line when it isn't yours to make
  clearTimeout(leadT);if(mode!=='exp'||!ex?.guide||!onLine())return;const n=ex.mv.length,me=ex;
  if(n>=ex.line.p.length){if(ex.guide==='play'){ex.guide='';draw()}return}
  if(ex.guide==='me'&&mine())return;
  leadT=setTimeout(()=>{if(ex===me&&ex.mv.length===n&&ex.guide&&mode==='exp')exMove(ex.line.p[n])},ex.guide==='play'?900:650)}
function drawGuide(){
  const L=mode==='exp'&&ex?.line?.p.length?ex.line:null,n=ex?.mv.length;let t='',bs=[];
  if(L){const on=onLine(),done=n>=L.p.length;
    if(!ex.guide){if(!n){t=' ';bs=[['me','Guide me'],['play','Play it out'],['jump','Jump there']]}}
    else if(ex.guide==='play'){t=`<strong>${esc(L.n)}</strong><span>Move ${Math.floor(n/2)+1}</span>`;bs=[['stop','Stop']]}
    else if(!on){const i=ex.mv.findIndex((m,j)=>uciOf(m)!==L.p[j]),end=i<0||i>=L.p.length;
      if(end){t="<strong>You've finished the line.</strong><span>Everything from here is your own.</span>";bs=[['again','Go again']]}
      else{t=`<strong>That leaves the line.</strong><span>You played ${esc(ex.mv[i].san)}. The line plays ${esc(L.san[i])} here.</span>`;bs=[['back','Go back'],['stop','Keep exploring']]}}
    else if(done){t=`<strong>That's the whole line. Nice.</strong><span>${esc(L.n)}. Keep playing from here, or go again.</span>`;bs=[['again','Go again'],['stop','Keep exploring']]}
    else if(mine()){const m=guideMove();t=`<strong>Play ${esc(L.san[n])}</strong><span>${esc(words(m))}. Your move, ${Math.floor(n/2)+1} of ${Math.ceil(L.p.length/2)}.</span>`;bs=[['stop','Stop']]}
    else{t=`<strong>Good. ${xp.side==='w'?'Black':'White'} plays ${esc(L.san[n])}.</strong><span>Watch the board.</span>`;if(!n)t=t.replace('Good. ','');bs=[['stop','Stop']]}}
  document.querySelector('.main').classList.toggle('led',!!L&&!!ex.guide);const h=t&&`${t===' '?'':`<p>${t}</p>`}<div>${bs.map(([k,x])=>`<button data-g="${k}">${x}</button>`).join('')}</div>`;$('guide').hidden=!h;if($('guide').dataset.h!==h){$('guide').dataset.h=h;$('guide').innerHTML=h}}
$('guide').onclick=e=>{const k=e.target.closest('button')?.dataset.g;if(!k)return;scrollTo(0,0);const L=ex.line;
  if(k==='jump'){const a=playPath(L.p);ex={...a,line:L,guide:'',redo:[]};draw();return score()}
  if(k==='stop'){ex.guide='';clearTimeout(leadT);return draw()}
  if(k==='back'){const i=ex.mv.findIndex((m,j)=>uciOf(m)!==L.p[j]);while(ex.mv.length>i)undo();ex.redo=L.p.slice(i).reverse();draw();return lead()}
  if(k==='again')ex={fens:[ex.fens[0]],mv:[],ev:[],redo:[...L.p].reverse(),line:L,guide:'me'};
  bot=false;ex.guide=k==='play'?'play':'me';sel=null;draw();score();lead()};
const placeXp=()=>{const s=$('xpside'),g=$('xg');if(innerWidth<=800){$('lstrip').after(s);$('exb').after(g)}else{$('right').prepend(s);s.append(g)}};
addEventListener('resize',()=>{if(mode==='exp')placeXp()});
function been(){ // every position from your games, up to move 20
  if(xix?.n===games.length&&xix.h===hver)return xix.m;const m=new Map();
  for(const g of vg())if(!g.demo)for(let i=0;i<g.mv.length&&i<40;i++){const h=hash(key(g.fens[i]));m.has(h)?m.get(h).push([g,i]):m.set(h,[[g,i]])}
  xix={n:games.length,h:hver,m};return m}
const tallyOf=a=>wdl(a.map(x=>x[0]));
function options(c){
  const here=(been().get(hash(key(c.fen())))||[]).filter(([g])=>g.side===xp.side),by=new Map();for(const x of here){const k=x[0].mv[x[1]].san;by.has(k)?by.get(k).push(x):by.set(k,[x])}
  const R=rated.get(c.fen())||{},sg=c.turn()==='w'?1:-1,best=ex.ev[ex.fens.length-1]?.best,out=[],so=ex.mv.map(m=>m.san),depth=new Map(); // depth: how many library lines continue with each move
  for(const o of ECO)if(o.p.length>so.length&&so.every((x,i)=>x===o.p[i]))depth.set(o.p[so.length],(depth.get(o.p[so.length])||0)+1);
  for(const m of c.moves({verbose:true})){c.move(m);const nx=c.fen(),h=hash(key(nx));c.undo();const n=ecoPos.get(h),g=by.get(m.san)||[],top=uciOf(m)===best;
    const v=R[uciOf(m)],k=kind(c.fen(),m,nx,ex.ev[ex.fens.length-1]);if(n!==undefined||ecoMid.has(h)||g.length||top||v!==undefined)out.push({m,bk:n!==undefined||ecoMid.has(h),n:n===undefined?'':ECO[n].n,g,top,k,v:v===undefined?-1e9:v*sg})}
  return{here,out:out.sort((a,b)=>b.g.length-a.g.length||b.top-a.top||(depth.get(b.m.san)||0)-(depth.get(a.m.san)||0)||b.v-a.v)};
}
const rated=new Map(); // position -> {move: score from White's side}
function kind(f,m,next,A){ // rating for a move in Explore; '' until it has been checked
  const u=uciOf(m);if(A?.best===u||/#/.test(m.san))return'Best';if(book[xp.side][key(f)]?.[m.san])return'Book';
  const R=rated.get(f);if(!R||!(u in R))return'';const s=f.split(' ')[1]==='w'?1:-1,d=win(Math.max(...Object.values(R).map(v=>v*s)))-win(R[u]*s);
  return d<10&&inLib(next)?'Book':grade(d)}
async function weigh(f){
  const still=()=>mode==='exp'&&ex&&ex.fens[ex.fens.length-1]===f;
  try{
    if(!rated.has(f)){const t=(await evalFen(f,12,6)).top.filter(Boolean);rated.set(f,Object.fromEntries(t.map(x=>[x.u,x.cp])));if(still())draw()}
    const R=rated.get(f);
    for(const x of options(new Chess(f)).out.slice(0,10)){const u=uciOf(x.m);if(u in R)continue;if(!still())return;
      const d=new Chess(f);d.move(x.m);R[u]=d.in_checkmate()?(d.turn()==='w'?-10000:10000):d.game_over()?0:(await evalFen(d.fen(),11)).cp;if(still())draw()}
  }catch{}
}
const words=m=>m.san.startsWith('O-O-O')?'Castles queenside':m.san.startsWith('O-O')?'Castles':(m.captured?`${PN[m.piece]||'king'} takes ${PN[m.captured]} on ${m.to}`:`${PN[m.piece]||'king'} to ${m.to}`).replace(/^./,x=>x.toUpperCase())+(/[+#]/.test(m.san)?', check':'');
function drawXp(c){
  const g=nameOf(ex),{here,out}=options(c),mine=c.turn()===xp.side,who=c.turn()==='w'?'White':'Black';
  $('oi').hidden=true;
  $('xh').textContent=c.game_over()?'The game is over here':mine?`Your options as ${who}`:`What ${who} can play next`;
  $('xrec').textContent=here.length?`You've been here ${here.length} time${here.length>1?'s':''} as ${xp.side==='w'?'White':'Black'}: ${tallyOf(here)}.`:`You haven't been here as ${xp.side==='w'?'White':'Black'} yet.`;
  const lv=live();$('xoff').hidden=lv.off<0;if(lv.off>=0){const d=new Chess(lv.fens[lv.off]),bk=d.moves().filter(m=>{d.move(m);const y=inLib(d.fen());d.undo();return y});
    $('xoff').textContent=`Off book since ${offText(lv)}. `+(bk.length?`Book moves there: ${bk.slice(0,6).join(', ')}.`:'The named lines end there, so Stockfish takes over.')}
  const bm=out.find(x=>x.top);$('xbest').hidden=!bm;if(bm){$('xbest').dataset.u=uciOf(bm.m);$('xbest').innerHTML=`${icon('Best')} Play the best move, ${esc(bm.m.san)}`}
  $('xm').innerHTML=out.slice(0,10).map(x=>`<button data-u="${uciOf(x.m)}"><strong>${esc(x.m.san)}</strong><span class="w1">${esc(words(x.m))}${x.n&&x.n!==g.name?`<span>${esc(short(x.n,family(g.name)))}</span>`:x.bk?'<span class="inb">In book</span>':''}</span><span class="r1"><span>${x.k?icon(x.k)+' '+x.k:'Checking...'}</span>${x.g.length?`<span class="nw">${tallyOf(x.g)}</span>`:''}</span></button>`).join('')||'<p class="mute">Tap the board to try any move.</p>';
  $('xg').innerHTML=here.length&&ex.mv.length?'<h2>Your games from here</h2>'+here.slice(0,8).map(([q,i])=>`<button data-g="${games.indexOf(q)}" data-p="${i}">${isFav(q)?'★ ':''}<strong>${esc(q.opp)}</strong> ${result(q)} ${day(q.date)}. ${esc(no(i)+' '+q.mv[i].san)}</button>`).join(''):'';
}
$('xm').onclick=$('xbest').onclick=e=>{const b=e.target.closest('button');if(b)exMove(b.dataset.u)};
$('xg').onclick=e=>{const b=e.target.closest('button');if(!b)return;const g=games[b.dataset.g],p=+b.dataset.p;setMode('rev');$('pick').value='all';$('ph').value='';noF();ver++;cur=g;ply=p;clear();look=false;render();document.querySelector('.tabs').scrollIntoView({block:'start'})};
const xbox=(on,tab)=>{$('xpick').hidden=!on;document.querySelector('.main').classList.toggle('pick',!!on);$('xsum').setAttribute('aria-expanded',!!on);if(!on)return;
  const L=tab==='learn';$('pLearn').hidden=!L;$('pMatch').hidden=L;$('tLearn').setAttribute('aria-pressed',L);$('tMatch').setAttribute('aria-pressed',!L);if(L)drawFocus();scrollTo(0,0)};
$('xsum').onclick=()=>xbox($('xpick').hidden,'match');$('xdone').onclick=()=>xbox(false);$('tLearn').onclick=()=>xbox(true,'learn');$('tMatch').onclick=()=>xbox(true,'match');
$('toLearn').onclick=()=>{setup(false);if(mode!=='exp')setMode('exp');xbox(true,'learn')};
$('lstrip').onclick=e=>{const b=e.target.closest('button');if(!b)return;b.dataset.i?openFocus(focus[b.dataset.i]):xbox(true,'learn')};
$('xsave').onclick=()=>{const g=live(),n=g?.mv.length&&g.name;if(!n)return;const on=focus.some(f=>f.n===n&&f.s===xp.side);setFocus(on?focus.filter(f=>!(f.n===n&&f.s===xp.side)):[...focus,{n,s:xp.side}])};
function openFocus(f){ // put a saved opening on the board, from the side you play it
  const b=PICKS.has(f.n)?f.n:PICKS.has(f.n.split(',')[0])?f.n.split(',')[0]:family(f.n),c=/Defen[sc]e/.test(b)||(PICKS.get(b)?.p.length||0)%2===0?'b':'w';
  xp={w:'',b:'',v:'',l:'',side:f.s};if(PICKS.has(b))xp[c]=b;
  if(f.n!==b){variations();const t=topOf(f.n);if(t!==b)xp.v=t;if(f.n!==t)xp.l=f.n}
  cur.side=xp.side;cur.opp=xp.side==='w'?'Black':'White';$('xside').value=xp.side;$('xw').textContent=xp.w||'Anything';$('xb').textContent=xp.b||'Anything';openX('');xbox(false);savePrefs(true);loadLine();scrollTo(0,0)}
function openX(w){xopen=w;for(const k of 'wbvl')$('x'+k).setAttribute('aria-expanded',w===k);$('xsearch').hidden=!w;if(!w)return;$('xq').value='';$('xlab').textContent=w==='v'?'Pick a variation':w==='l'?`Pick a line in the ${vName(now.v)}`:`Pick ${w==='w'?"White's":"Black's"} opening`;$('xq').placeholder=w==='v'||w==='l'?'Search by name':'Try Caro-Kann, Najdorf or London';findX()}
function findX(){
  const q=plain($('xq').value),c=xopen;let l;
  if(c==='v'||c==='l'){
    const ws=q.split(' '),L=varList(c==='l'?now.v:'').filter(x=>ws.every(t=>plain(x.n).includes(t))),row=x=>`<button type="button" data-n="${esc(x.n)}"><b>${esc(c==='l'?x.n.slice(now.v.length).replace(/^[:,] ?/,''):vName(x.n))}</b>${x.g.length?` <span>You: ${tallyOf(x.g.map(g=>[g]))}</span>`:''}<br><span>${esc(moves(sans(x.p)))}</span></button>`;
    const A=L.filter(x=>x.fits),B=L.filter(x=>!x.fits);
    $('xres').innerHTML=(q?'':`<button type="button" data-n="">${c==='l'?'Main position':'None, just the opening'}</button>`)+A.map(row).join('')+(B.length?`<p class="xgh">${vix.other?`These need different moves from the ${esc(vix.other)}`:'These need different early moves'}</p>`+B.map(row).join(''):'')+(L.length?'':'<p>Nothing by that name.</p>');return}
  if(q){const w=q.split(' ');l=LOOK.filter(x=>w.every(t=>x.k.includes(t))).sort((a,b)=>!a.k.startsWith(q)-!b.k.startsWith(q)||!a.own-!b.own||a.p.length-b.p.length).slice(0,25)}
  else{const n=new Map(),by=x=>/Defen[sc]e/.test(x.n)||x.p.length%2===0?'b':'w';for(const g of vg())if(!g.demo){const f=family(g.name);n.set(f,(n.get(f)||0)+1)}
    l=[...new Set([...focus.filter(f=>f.s===c).map(f=>f.n),...[...n].sort((a,b)=>b[1]-a[1]).map(x=>x[0]).filter(x=>PICKS.has(x)&&by(PICKS.get(x))===c).slice(0,8),...POPULAR.filter(x=>PICKS.has(x)&&by(PICKS.get(x))===c)])].map(x=>PICKS.get(x)).filter(Boolean)}
  const oth=c==='w'?xp.b:xp.w,okd=l.filter(x=>fit(x.n,oth)),no2=l.filter(x=>!fit(x.n,oth)),row=x=>`<button type="button" data-n="${esc(x.n)}">${esc(x.n)}<br><span>${esc(moves(x.p))}</span></button>`;
  $('xres').innerHTML='<button type="button" data-n="">Anything</button>'+okd.map(row).join('')+(no2.length?`<p class="xgh">These can't meet the ${esc(oth)}</p>`+no2.map(row).join(''):'')+(q&&!l.length?'<p>No opening by that name.</p>':'');
}
$('xw').onclick=()=>openX(xopen==='w'?'':'w');$('xb').onclick=()=>openX(xopen==='b'?'':'b');$('xv').onclick=()=>openX(xopen==='v'?'':'v');$('xl').onclick=()=>openX(xopen==='l'?'':'l');$('xq').oninput=findX;
$('xres').onclick=e=>{const b=e.target.closest('button');if(!b)return;xp[xopen]=b.dataset.n;if(xopen==='v')xp.l='';if(xopen==='l')xp.v=now.v;if(xopen==='w'||xopen==='b'){xp.v=xp.l='';$('x'+xopen).textContent=b.dataset.n||'Anything'}if(/[vl]/.test(xopen)||(xp.w&&xp.b))xbox(false);openX('');savePrefs(true);loadLine()};
$('xside').onchange=()=>{xp.side=$('xside').value;cur.side=xp.side;cur.opp=xp.side==='w'?'Black':'White';savePrefs(true);bot=false;draw()};
// exact lines
function saveLines(){const{n,bad}=loadBook();refresh();if(bad.length){$('lineMsg').textContent='Not saved. Check line '+bad.join(', ')+'.';return}savePrefs(true);$('lineMsg').textContent=n?n+' line'+(n>1?'s':'')+' saved.':'No lines set.'}
const addLines=t=>{const have=new Set($('lines').value.split('\n').map(x=>x.trim()));$('lines').value=[$('lines').value.trim(),...t.filter(x=>!have.has(x))].filter(Boolean).join('\n');saveLines()};
$('saveLines').onclick=saveLines;
$('repFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;const l=linesFromPgn(await f.text(),$('repSide').value);e.target.value='';if(l.length)addLines(l);else $('lineMsg').textContent='No lines found in that file.'};
// the username is remembered as soon as it's typed
let okT=0;
$('user').oninput=()=>{const u=$('user').value.trim();try{if(u)localStorage.chessUser=u;else localStorage.removeItem('chessUser');$('userOk').textContent='';clearTimeout(okT);if(u)okT=setTimeout(()=>$('userOk').textContent='Saved',500)}catch{}};
$('theme').value=document.documentElement.dataset.theme||'dark';
$('theme').onchange=()=>{const v=$('theme').value;document.documentElement.dataset.theme=v;try{localStorage.schoolTheme=v}catch{}};
let sure=0;
$('forget').onclick=()=>{if(!sure){$('forget').textContent='Tap again to clear games, favorites and progress';sure=setTimeout(()=>{sure=0;$('forget').textContent='Clear saved games'},4000);return}
  clearTimeout(sure);sure=0;$('forget').textContent='Clear saved games';run++;try{localStorage.removeItem('omfGames')}catch{}done={};favs=new Set();hid=new Set();hver++;$('hidMsg').hidden=true;savePrefs(true);games=[];cur=null;ver++;idle();clear();fillPickers();drawFocus();render();say('Saved games cleared.')};
try{$('user').value=localStorage.chessUser||'';const p=JSON.parse(localStorage.schoolmate||'null');if(p)adopt(p);else{done=JSON.parse(localStorage.chessDone||'{}');if(localStorage.chessLines)$('lines').value=localStorage.chessLines}}catch{}
loadBook();
const sanLine=(fen,pv)=>{const c=new Chess(fen),o=[];for(const u of (pv||'').trim().split(/\s+/).slice(0,8)){const m=c.move(u,{sloppy:true});if(!m)break;o.push(m.san)}return o.join(' ')};
let saved=null;try{saved=JSON.parse(localStorage.omfGames||'null')}catch{}
const demo=()=>start(async()=>[parse('[White "You"]\n[Black "Sample opponent"]\n[Result "0-1"]\n\n1. e4 e5 2. Nc3 Nf6 3. f4 d5 4. fxe5 Nxe4 5. d3 Qh4+ 6. g3 Nxg3 7. Nf3 Qh5 8. Nxd5 Bg4 9. Nf4 Bxf3 10. Nxh5 Bxh5 11. hxg3 Nc6 0-1','You')],true),
  sent=()=>{const m=location.hash.match(/^#p=([\w-]+)$/);return!!m&&openShared(unpack(m[1]))};
if(saved?.games?.length){owner=saved.user;games=saved.games.map(restore);ver++;fillPickers();cur=shown()[0];ply=stops(cur)[0]?.p??0;render();say(games.length+' saved games loaded. ',true);sent();latest(true)}
else if(sent())first=()=>{setTimeout(()=>{setup(true);demo()})};
else{setup(true);demo()}
addEventListener('hashchange',sent);
drawFocus();
