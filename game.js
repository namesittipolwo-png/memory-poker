'use strict';
const el=id=>document.getElementById(id);
const room=new URLSearchParams(location.search).get('room'),host=!room;
const guests=new Map(), names=new Map();
const cleanName=v=>String(v||'').replace(/\s+/g,' ').trim().slice(0,16);
let myName='';try{myName=cleanName(localStorage.getItem('hit-stay:name'));}catch{}
let peer, link, table, state, invite, closed=false, watchdog, revision=0;
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(label, fn, style='primary', parent=el('actions')) {
  const control = element('button', style, label);
  control.type = 'button';
  control.onclick = fn;
  parent.append(control);
  return control;
}
function screen(message){el('status').textContent=message;el('actions').replaceChildren();}
function fail(message){
  if(closed)return;closed=true;clearTimeout(watchdog);peer?.destroy();
  TableAnnouncer.stop();
  screen(message);button('กลับหน้าหลัก',()=>location.assign('./'));
}
function nameField(){
  const label=element('label','name-field');
  const input=element('input');
  input.maxLength=16;input.value=myName;input.autocomplete='nickname';
  input.placeholder=host?'ผู้เล่น 1':'ใส่ชื่อของคุณ';
  input.oninput=()=>{
    myName=cleanName(input.value);
    try{localStorage.setItem('hit-stay:name',myName);}catch{}
    if(host){names.set(1,myName);if(invite&&!table&&!closed)showRoster();}
    else sendName();
  };
  label.append(element('span','','ชื่อที่ผู้ประกาศจะเรียก'),input);
  (el('intro').querySelector('.intro-title')||el('intro')).append(label);
}
function sendName(){if(link?.open&&!state)link.send({type:'name',name:myName});}
function showRoster(){
  const ids=[1,...[...guests].filter(([,c])=>c.open).map(([id])=>id)];
  const list=ids.map(id=>names.get(id)||'ผู้เล่น '+id);
  el('status').textContent=(list.length===1?'รอเพื่อนเข้าห้อง':'พร้อมเล่น · '+list.length+' คน')+' · '+list.join(', ');
  return list.length;
}
function lobby(){
  screen('');
  names.set(1,myName);
  const count = showRoster();
  const artwork = el('intro').querySelector('.hero-art');
  if (artwork && typeof qrcode === 'function') {
    try {
      const code = qrcode(0, 'M');
      code.addData(invite, 'Byte');
      code.make();
      const figure = element('figure', 'invite-qr');
      const image = element('img');
      image.alt = 'QR สำหรับเข้าร่วมห้องนี้';
      image.src = code.createDataURL(4, 16);
      figure.append(image, element('figcaption', '', 'สแกนเข้าห้อง'));
      artwork.replaceWith(figure);
    } catch {
      // The copyable link remains available for URLs larger than a QR code.
    }
  }
  const group=element('div','invite-link');
  const input=element('input');input.readOnly=true;input.value=invite;input.setAttribute('aria-label','ลิงก์เชิญเพื่อน');group.append(input);
  el('actions').append(group);
  button('คัดลอกลิงก์',async()=>{try{await navigator.clipboard.writeText(invite);el('status').textContent='คัดลอกแล้ว · ส่งลิงก์ให้เพื่อน';}catch{input.select();el('status').textContent='คัดลอกลิงก์ที่เลือกไว้';}},'secondary',group);
  if(count>1)button('ทอยลูกเต๋า',()=>{
    for(const [id,c] of guests){if(!c.open){guests.delete(id);c.close();}}
    names.set(1,myName);
    table=new Table([1,...guests.keys()],names);publish();
  });
}
function connect(){
  screen('กำลังเชื่อมต่อ…');watchdog=setTimeout(()=>fail('เชื่อมต่อห้องไม่สำเร็จ'),30000);
  peer=new Peer();peer.on('error',()=>fail('เชื่อมต่อห้องไม่ได้ กรุณาเปิดห้องใหม่'));
  peer.on('open',id=>{
    if(!host){
      link=peer.connect(room,{reliable:true,metadata:{game:'hit-stay'}});
      link.on('open',sendName);
      link.on('data',m=>{if(m.type==='wait'){clearTimeout(watchdog);screen('เข้าห้องแล้ว รอเจ้าของห้องทอยลูกเต๋า');}
        if(m.type==='state'){clearTimeout(watchdog);present(m);}});
      link.on('close',()=>fail('ห้องปิดหรือห้องเต็มแล้ว'));link.on('error',()=>fail('ขาดการเชื่อมต่อ'));return;
    }
    clearTimeout(watchdog);const url=new URL(location.href);url.searchParams.set('room',id);invite=url.href;lobby();
  });
  peer.on('connection',c=>{
    if(!host||table||guests.size>=4||c.metadata?.game!=='hit-stay'){c.on('open',()=>c.close());return;}
    let id=2;while(guests.has(id))id++;
    guests.set(id,c);
    c.on('open',()=>{if(table||guests.get(id)!==c){c.close();return;}c.send({type:'wait'});lobby();});
    c.on('data',m=>{
      if(guests.get(id)===c && !table && m?.type==='name'){names.set(id,cleanName(m.name));lobby();return;}
      if(guests.get(id)===c && table && m?.type==='act' && m.round===table.round && (m.revision===hostRevision || table.phase==='reveal' && m.action==='show'))takeAction(id,m.action,m.value);});
    function leave(){if(guests.get(id)!==c||closed)return;guests.delete(id);names.delete(id);if(table)fail('ผู้เล่นออกจากห้อง เกมสิ้นสุดแล้ว');else lobby();}
    c.on('close',leave);c.on('error',leave);
  });
}
function takeAction(id,action,value){
  const player=table.seats.find(p=>p.id===id);
  const owed=table.price-player.paid;
  if(table.act(id,action,value)){
    // The reveal index is private until everyone has chosen.
    const event={id,action};
    if(action==='call')event.amount=owed;
    if(action==='raise')event.amount=value;
    publish(event);
  }
}
let hostRevision=0;
function publish(event){
  const packet={type:'state',revision:++hostRevision,event};
  for(const [id,c] of guests)if(c.open)c.send({...packet,state:table.view(id)});
  present({...packet,state:table.view(1)});
}
function present(packet){
  TableAnnouncer.enqueue(()=>{
    revision=packet.revision;
    const before=state;
    render(packet.state);
    return tableCues(before,packet.state,packet.event);
  });
}
function act(action,value){
  if(host){takeAction(1,action,value);}
  else{el('actions').replaceChildren();link.send({type:'act',action,value,round:state.round,revision});}
}
const seatUI = new Map();

function makeSeat(id, mine, label) {
  const row = element('section', mine ? 'my-seat' : 'seat');
  const head = element('div', mine ? 'ownhead' : 'seat-head');
  const name = element('strong', 'seat-name', mine ? 'มือคุณ' : label || 'ผู้เล่น '+id);
  const chips = element('small', 'stack');
  const badge = element('span', 'seat-state');
  const privateHand = element('div', 'hand hand-private');
  privateHand.setAttribute('role', 'group');
  privateHand.setAttribute('aria-label', 'ไพ่ในมือ');
  const publicHand = element('div', 'hand hand-public');
  publicHand.setAttribute('role', 'group');
  publicHand.setAttribute('aria-label', 'ไพ่เปิดบนโต๊ะ');
  const total = element('div', 'total');
  const score = element('strong');
  const delta = element('small');
  total.append(score, delta);
  head.append(name, chips, badge);
  if (mine) row.append(publicHand, head, privateHand, total);
  else row.append(head, privateHand, publicHand, total);
  el(mine ? 'own' : 'opponents').append(row);
  const ui = {row, chips, badge, privateHand, publicHand, total, score, delta, cards: []};
  seatUI.set(id, ui);
  return ui;
}

function renderSeat(s, p) {
  const mine = p.id === s.id;
  const ui = seatUI.get(p.id) || makeSeat(p.id, mine, p.name);
  const canChoose = mine && !p.fold && s.phase === 'reveal' && p.open < 0;
  ui.row.classList.toggle('active', s.turn === p.id || canChoose);
  ui.row.classList.toggle('folded', p.fold);
  ui.row.classList.toggle('winner', p.award > 0);
  ui.chips.textContent = p.chips;
  ui.chips.setAttribute('aria-label', p.chips+' ชิป');
  ui.chips.title = p.chips+' ชิป';
  let badge = '';
  if (p.award) badge = '+'+p.award+' ชิป';
  else if (!p.hand.length) badge = 'ออก';
  else if (p.fold) badge = 'หมอบ';
  else if (s.phase === 'draw' && p.done) badge = 'หยุด';
  ui.badge.hidden = !badge;
  ui.badge.textContent = badge;

  // Keep existing cards mounted while the other seats take their turns.
  p.hand.forEach((value, index) => {
    const tag = canChoose ? 'button' : 'span';
    const zone = index === p.open || index >= 3 ? ui.publicHand : ui.privateHand;
    let card = ui.cards[index];
    if (card?.localName !== tag) {
      const replacement = element(tag, 'card');
      if (card) card.replaceWith(replacement);
      card = replacement;
      ui.cards[index] = replacement;
    }
    // A new round can reuse elements from either row. Insert by deal order.
    if (card.parentElement !== zone) {
      const later = Array.from(zone.children).find(node => Number(node.dataset.index) > index);
      zone.insertBefore(card, later || null);
    }
    card.dataset.seat = p.id;
    card.dataset.index = index;
    card.className = 'card';
    card.classList.toggle('back', value === null);
    card.classList.toggle('negative', value < 0);
    card.textContent = value === null ? '◆' : value === -1 ? '−1' : value;
    if (canChoose) {
      card.type = 'button';
      card.setAttribute('aria-label', 'เปิดไพ่ '+value+' ใบที่ '+(index+1));
      card.onclick = () => {
        if (closed || state !== s) return;
        for (const b of ui.privateHand.querySelectorAll('button')) b.disabled = true;
        act('show', index);
      };
    } else {
      card.setAttribute('aria-label', value === null ? 'ไพ่คว่ำ' : 'ไพ่ '+value);
    }
  });
  while (ui.cards.length > p.hand.length) ui.cards.pop().remove();
  ui.publicHand.hidden = !ui.publicHand.childElementCount && !canChoose;
  ui.publicHand.classList.toggle('awaiting-card', canChoose);
  const visible = p.hand.length > 0 && p.hand.every(v => v !== null);
  ui.total.hidden = !visible;
  if (visible) {
    const sum = p.hand.reduce((a,b) => a+b, 0);
    const gap = s.limit-sum;
    ui.score.textContent = sum+' / '+s.limit;
    ui.delta.textContent = !mine ? '' : gap < 0 ? 'เกิน '+(-gap)+' แต้ม' : gap === 0 ? 'พอดี' : 'เหลือ '+gap+' แต้ม';
    ui.total.className = 'total'+(gap < 0 ? ' over' : gap === 0 ? ' exact' : '');
  }
}

function render(s) {
  const previous = state;
  const origins = new Map();
  if (previous?.round === s.round) {
    for (const card of document.querySelectorAll('.card[data-seat][data-index]')) {
      origins.set(card.dataset.seat+':'+card.dataset.index, card.getBoundingClientRect());
    }
  }
  state = s;
  const me = s.seats.find(p => p.id === s.id);
  document.body.dataset.mode = 'play';
  el('intro').hidden = true;
  el('center').hidden = false;
  el('round').textContent = 'รอบ '+s.round;
  el('limit').textContent = s.limit;
  el('pot').textContent = s.pot;
  for (const p of s.seats) renderSeat(s, p);
  renderActions(s, me);
  animateTable(previous, s, origins);
  playTableSounds(previous, s);
}

function renderActions(s, me) {
  if (s.phase === 'result') {
    const remaining = s.seats.filter(p => p.chips > 0);
    const winners = s.seats.filter(p => p.award > 0);
    const winner = winners[0];
    const label = winner.id === s.id ? 'คุณ' : seatName(s, winner.id)+' ';
    screen(winners.length > 1 ? 'แบ่งกองกลาง' : label+(remaining.length === 1 ? 'ชนะเกม' : 'ชนะรอบนี้'));
    if (host && remaining.length > 1) button('ทอยรอบถัดไป', () => {table.next();publish();});
    return;
  }
  if (s.phase === 'reveal') {
    screen(!me.hand.length ? 'ชมเกม' : me.open < 0 ? 'แตะไพ่ 1 ใบเพื่อวางด้านหน้า' : 'รอเพื่อนเลือกไพ่');
    return;
  }
  const phase = {bet1:'ลงชิป ①',bet2:'ลงชิป ②',draw:'จั่วหรือหยุด'}[s.phase];
  screen(s.turn === s.id ? 'ตาคุณ · '+phase : 'ตา '+seatName(s, s.turn)+' · '+phase);
  if (s.turn !== s.id) return;
  if (s.phase === 'draw') {
    button('จั่วไพ่', () => act('hit'));
    button('หยุด', () => act('stay'), 'secondary');
    return;
  }
  const owed = s.price-me.paid;
  button(owed ? 'ตาม '+owed : 'ผ่าน', () => act('call'));
  if (s.cap > s.price) {
    const group = element('div', 'bet-control');
    const input = element('input');
    input.type = 'number';
    input.min = s.price+1;
    input.max = s.cap;
    input.value = input.min;
    input.required = true;
    input.setAttribute('aria-label', 'เกทับเป็นยอดรวม');
    group.append(input);
    el('actions').append(group);
    button('เกทับ', () => {
      if (input.reportValidity()) act('raise', Number(input.value));
    }, 'secondary', group);
  }
  button('หมอบ', () => act('fold'), 'quiet');
}

document.body.dataset.mode = 'lobby';
screen(host ? '2–5 ผู้เล่น' : 'เพื่อนเชิญคุณเข้าโต๊ะ');
button(host ? 'สร้างห้อง' : 'เข้าห้อง', connect);
nameField();

