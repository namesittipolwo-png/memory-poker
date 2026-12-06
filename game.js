'use strict';
const el = id => document.getElementById(id);
const suits = '♣♦♥♠';
const ranks = '23456789TJQKA';
const names = ['ไพ่สูง','หนึ่งคู่','สองคู่','ตอง','สเตรต','ฟลัช','ฟูลเฮาส์','โฟร์การ์ด','สเตรตฟลัช'];
const face = c => ranks[c%13].replace('T','10') + suits[Math.floor(c/13)];
function score(cards) {
  const values = cards.map(c => c%13+2).sort((a,b)=>b-a);
  const flush = cards.every(c=>Math.floor(c/13)===Math.floor(cards[0]/13));
  const groups = [...new Set(values)].map(v=>[values.filter(x=>x===v).length,v])
    .sort((a,b)=>b[0]-a[0] || b[1]-a[1]);
  const straight = groups.length===5 && (values[0]-values[4]===4 ? values[0] : values.join()==='14,5,4,3,2' ? 5 : 0);
  const counts = groups.map(g=>g[0]).join('');
  const category = flush && straight ? 8 : counts==='41' ? 7 : counts==='32' ? 6 : flush ? 5 : straight ? 4 : counts==='311' ? 3 : counts==='221' ? 2 : counts==='2111' ? 1 : 0;
  return [category,...(straight ? [straight] : groups.map(g=>g[1]))].reduce((n,v,i)=>n+v*15**(5-i),0);
}
function shuffle(array) {
  for(let i=array.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [array[i],array[j]]=[array[j],array[i]];
  }
  return array;
}
const room = new URLSearchParams(location.search).get('room');
const host = !room;
let peer, conn, deck, picks, theirs, locked, phase, round=0, timer, watchdog;
const status = s => el('status').textContent=s;
function button(label,click) {
  const b=document.createElement('button');
  b.textContent=label; b.onclick=click; el('actions').append(b); return b;
}
function clearActions(){el('actions').replaceChildren();}
function fail() {
  phase='closed'; clearInterval(timer); clearTimeout(watchdog); clearActions();
  el('clock').textContent=''; el('board').replaceChildren(); el('shared').textContent='';
  status('การเชื่อมต่อสิ้นสุดหรือเข้าห้องไม่ได้ กรุณาสร้างห้องใหม่และส่งลิงก์อีกครั้ง');
  peer?.destroy();
}
function connect(){
  clearActions(); status('กำลังเชื่อมต่อห้อง…');
  watchdog=setTimeout(fail,30000);
  peer=new Peer();
  peer.on('error',fail);
  peer.on('open',id=>{
    if(!host){wire(peer.connect(room,{reliable:true}));return;}
    clearTimeout(watchdog);status('ส่งลิงก์ให้เพื่อน 1 คน แล้วเปิดหน้านี้ค้างไว้');
    const url=new URL(location.href);url.searchParams.set('room',id);
    const input=document.createElement('input');input.id='invite';input.readOnly=true;input.value=url.href;
    el('actions').append(input);button('คัดลอกลิงก์',async()=>{
      try{await navigator.clipboard.writeText(url.href);status('คัดลอกแล้ว • รอเพื่อนเข้าห้อง');}
      catch{input.select();status('เลือกลิงก์แล้ว กดคัดลอกเพื่อส่งให้เพื่อน');}
    });
  });
  peer.on('connection',c=>{if(!host || conn){c.on('open',()=>c.close());return;}wire(c);});
}
function wire(c){
  conn=c;c.on('close',fail);c.on('error',fail);
  c.on('open',()=>{clearTimeout(watchdog);clearActions();status(host?'เพื่อนเข้าห้องแล้ว':'เข้าห้องแล้ว • รอเจ้าของห้องเริ่มเกม');if(host)button('เริ่มดวล',deal);});
  c.on('data',m=>{
    if(!m || phase==='closed')return;
    if(!host && m.type==='deal' && m.round===round+1 && Array.isArray(m.deck) && m.deck.length===19 && new Set(m.deck).size===19 && m.deck.every(x=>Number.isInteger(x)&&x>=0&&x<52))start(m.deck);
    if(m.type==='pick' && m.round===round && !theirs && Array.isArray(m.picks) && m.picks.length===2 && new Set(m.picks).size===2 && m.picks.every(x=>Number.isInteger(x)&&x>=0&&x<16)){theirs=m.picks;finish();}
  });
}
function deal(){const cards=shuffle(Array.from({length:52},(_,i)=>i)).slice(0,19);conn.send({type:'deal',round:round+1,deck:cards});start(cards);}
function countdown(seconds,next){
  clearInterval(timer);const end=Date.now()+seconds*1000;
  function tick(){const left=Math.max(0,Math.ceil((end-Date.now())/1000));el('clock').textContent=left+' s';if(!left){clearInterval(timer);next();}}
  timer=setInterval(tick,160);tick();
}
function start(cards){
  round++;deck=cards;picks=[];theirs=null;locked=false;phase='memory';clearActions();
  el('shared').textContent='';status('รอบ '+round+' • จำตำแหน่งไพ่');board();
  countdown(20,()=>{phase='select';status('เลือก 2 ช่องให้เข้ากับไพ่กองกลาง');el('shared').textContent=deck.slice(16).map(face).join('　');board();
    button('ยืนยันไพ่',lock).disabled=true;countdown(60,lock);});
}
function board(){
  el('board').replaceChildren();
  deck.slice(0,16).forEach((card,i)=>{
    const b=document.createElement('button'),hide=phase==='select';
    b.className='card '+(hide?'back':([1,2].includes(Math.floor(card/13))?'red':''))+(picks.includes(i)?' picked':'');
    b.textContent=hide?String.fromCharCode(65+i):face(card);
    b.disabled=!hide || locked;
    b.onclick=()=>{if(picks.includes(i))picks=picks.filter(x=>x!==i);else if(picks.length<2)picks.push(i);
      board();el('actions').firstChild.disabled=picks.length!==2;};el('board').append(b);
  });
}
function lock(){
  if(locked)return;locked=true;clearInterval(timer);
  const spare=shuffle(Array.from({length:16},(_,i)=>i).filter(i=>!picks.includes(i)));while(picks.length<2)picks.push(spare.pop());
  conn.send({type:'pick',round,picks});clearActions();board();el('clock').textContent='';status('ยืนยันแล้ว • รอเพื่อนเลือกไพ่');finish();
}
function finish(){
  if(!locked || !theirs)return;
  phase='result';board();
  const hand=pair=>score([...deck.slice(16),...pair.map(i=>deck[i])]);
  const best=picks.slice();for(let i=0;i<16;i++)for(let j=i+1;j<16;j++)if(hand([i,j])>hand(best)){best[0]=i;best[1]=j;}
  const line=p=>p.map(i=>face(deck[i])).join(' ')+'  ·  '+names[Math.floor(hand(p)/15**5)];
  status([hand(picks)>hand(theirs)?'คุณชนะ':hand(picks)<hand(theirs)?'เพื่อนชนะ':'เสมอ','คุณ  '+line(picks),'เพื่อน  '+line(theirs),'มือดีที่สุด  '+line(best)].join('\n'));
  if(host)button('เล่นรอบถัดไป',deal);
}
status(host?'ดวลความจำกับเพื่อน • ผู้เล่น 2 คน':'คุณได้รับคำเชิญให้ดวล Memory Poker');
button(host?'สร้างห้องดวล':'เข้าห้องดวล',connect);
