'use strict';
const el=id=>document.getElementById(id);
const room=new URLSearchParams(location.search).get('room'),host=!room;
const guests=new Map();
let peer, link, table, state, invite, closed=false, watchdog, revision=0;
function button(label,fn){const b=document.createElement('button');b.textContent=label;b.onclick=fn;el('actions').append(b);}
function screen(message){el('status').textContent=message;el('actions').replaceChildren();}
function fail(message){
  if(closed)return;closed=true;clearTimeout(watchdog);peer?.destroy();
  screen(message);button('กลับหน้าหลัก',()=>location.assign('./'));
}
function lobby(){
  screen('ห้องของคุณ · ผู้เล่น '+(guests.size+1)+'/5 คน');
  const input=document.createElement('input');input.readOnly=true;input.value=invite;input.setAttribute('aria-label','ลิงก์เชิญเพื่อน');el('actions').append(input);
  button('คัดลอกลิงก์เชิญ',async()=>{try{await navigator.clipboard.writeText(invite);el('status').textContent='คัดลอกแล้ว ส่งให้เพื่อนและเปิดห้องนี้ค้างไว้';}catch{input.select();}});
  if([...guests.values()].some(c=>c.open))button('ทอยลูกเต๋าและเริ่มเกม',()=>{
    for(const [id,c] of guests){if(!c.open){guests.delete(id);c.close();}}
    table=new Table([1,...guests.keys()]);publish();
  });
}
function connect(){
  screen('กำลังเชื่อมต่อ…');watchdog=setTimeout(()=>fail('เชื่อมต่อห้องไม่สำเร็จ'),30000);
  peer=new Peer();peer.on('error',()=>fail('เชื่อมต่อห้องไม่ได้ กรุณาเปิดห้องใหม่'));
  peer.on('open',id=>{
    if(!host){
      link=peer.connect(room,{reliable:true,metadata:{game:'hit-stay'}});
      link.on('data',m=>{if(m.type==='wait'){clearTimeout(watchdog);screen('เข้าห้องแล้ว รอเจ้าของห้องทอยลูกเต๋า');}
        if(m.type==='state'){clearTimeout(watchdog);revision=m.revision;render(m.state);}});
      link.on('close',()=>fail('ห้องปิดหรือห้องเต็มแล้ว'));link.on('error',()=>fail('ขาดการเชื่อมต่อ'));return;
    }
    clearTimeout(watchdog);const url=new URL(location.href);url.searchParams.set('room',id);invite=url.href;lobby();
  });
  peer.on('connection',c=>{
    if(!host||table||guests.size>=4||c.metadata?.game!=='hit-stay'){c.on('open',()=>c.close());return;}
    let id=2;while(guests.has(id))id++;
    guests.set(id,c);
    c.on('open',()=>{if(table||guests.get(id)!==c){c.close();return;}c.send({type:'wait'});lobby();});
    c.on('data',m=>{if(guests.get(id)===c && table && m?.type==='act' && m.round===table.round && (m.revision===revision || table.phase==='reveal' && m.action==='show')){table.act(id,m.action,m.value);publish();}});
    function leave(){if(guests.get(id)!==c||closed)return;guests.delete(id);if(table)fail('ผู้เล่นออกจากห้อง เกมสิ้นสุดแล้ว');else lobby();}
    c.on('close',leave);c.on('error',leave);
  });
}
function publish(){
  revision++;render(table.view(1));
  for(const [id,c] of guests)if(c.open)c.send({type:'state',revision,state:table.view(id)});
}
function act(action,value){
  if(host){table.act(1,action,value);publish();}
  else{el('actions').replaceChildren();link.send({type:'act',action,value,round:state.round,revision});}
}
function render(s){
  const prior=state;
  state=s;
  const me=s.seats.find(p=>p.id===s.id);
  const fresh=prior?.round!==s.round;
  const choose=s.phase==='reveal'&&!me.fold&&me.open<0;
  const names={reveal:'แตะไพ่ในมือ 1 ใบเพื่อเปิดให้โต๊ะเห็น',bet1:'ลงชิปรอบแรก',draw:'จั่วหรือหยุด',bet2:'ลงชิปรอบสอง',result:'ผลรอบ'};
  screen(names[s.phase]+(s.turn?' · '+(s.turn===s.id?'ตาคุณ':'รอผู้เล่น '+s.turn):''));
  el('intro').hidden=true;el('center').hidden=false;
  el('round').textContent='รอบที่ '+s.round;
  el('limit').textContent=s.limit;el('pot').textContent=s.pot;
  if(fresh){el('limit').classList.remove('roll');void el('limit').offsetWidth;el('limit').classList.add('roll');}
  el('opponents').replaceChildren();el('own').replaceChildren();
  for(const p of s.seats){
    const mine=p.id===s.id, prev=prior?.seats.find(q=>q.id===p.id);
    const row=document.createElement('section'), head=document.createElement('div'), title=document.createElement('strong'), chips=document.createElement('small');
    if(!mine)row.className='seat'+(s.turn===p.id?' active':'');
    head.className=mine?'ownhead':'';
    title.textContent=(mine?'มือของคุณ':'ผู้เล่น '+p.id)+(p.fold?' · พัก':s.turn===p.id?' · ถึงตา':'');
    chips.textContent='　'+p.chips+' ชิป';head.append(title,chips);row.append(head);
    const hand=document.createElement('div');hand.className='hand';
    p.hand.forEach((v,i)=>{
      const selectable=mine&&choose;
      const card=document.createElement(selectable?'button':'span');
      card.className='card'+(v===null?' back':v<0?' negative':'');
      card.textContent=v===null?'◆':v===-1?'−1':v;
      if(v===null)card.setAttribute('aria-label','ไพ่คว่ำ');
      if(mine&&(i===p.open||i>=3))card.classList.add('shown');
      if(fresh || prev?.hand[i]!==v){card.classList.add('deal');card.style.animationDelay=(fresh?i*55:0)+'ms';}
      if(selectable){card.setAttribute('aria-label','เปิดไพ่ '+v+' ใบที่ '+(i+1));card.onclick=()=>{if(!closed && state===s){hand.querySelectorAll('button').forEach(b=>b.disabled=true);act('show',i);}};}
      hand.append(card);
    });
    row.append(hand);
    if(p.hand.length&&p.hand.every(v=>v!==null)){
      const total=p.hand.reduce((a,b)=>a+b,0),diff=s.limit-total;
      const note=document.createElement('div');note.textContent='รวม '+total+' แต้ม'+(mine?' · '+(diff===0?'พอดีเพดาน':diff<0?'เกินเพดาน '+(-diff):'อีก '+diff+' ถึงเพดาน'):'');
      row.append(note);
    }
    el(mine?'own':'opponents').append(row);
  }
  if(s.phase==='result'){
    const left=s.seats.filter(p=>p.chips>0);
    el('status').textContent=s.message+(left.length===1?' · ผู้เล่น '+left[0].id+' ชนะเกม':'');
    if(host && left.length>1)button('ทอยรอบถัดไป',()=>{table.next();publish();});
  }else if(s.phase==='reveal'&&!me.fold){
    if(me.open<0)return;
    else el('status').textContent='เลือกแล้ว รอผู้เล่นคนอื่น';
  }else if(s.turn===s.id){
    if(s.phase==='draw'){button('จั่วไพ่ · Hit',()=>act('hit'));button('หยุดจั่ว · Stay',()=>act('stay'));}
    else{
      const owed=s.price-me.paid;button(owed?'ตาม '+owed+' ชิป':'ผ่าน',()=>act('call'));
      if(s.cap>s.price){const n=document.createElement('input');n.type='number';n.min=s.price+1;n.max=s.cap;n.value=n.min;n.setAttribute('aria-label','ยอดชิปรวมของคุณในช่วงนี้');el('actions').append(n);
        button('เกทับเป็นยอดนี้',()=>{if(n.reportValidity()&&n.value!=='')act('raise',Number(n.value));});}
      button('หมอบ',()=>act('fold'));el('actions').lastChild.className='quiet';
    }
  }
}
screen(host?'เปิดโต๊ะสำหรับเพื่อน 2–5 คน':'คุณได้รับเชิญให้เล่น Hit, Stay');
button(host?'สร้างห้อง':'เข้าห้อง',connect);



