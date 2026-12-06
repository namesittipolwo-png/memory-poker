'use strict';

function seatName(state, id) {
  return state.seats.find(p => p.id === id)?.name || 'ผู้เล่น '+id;
}

function tableCues(before, state, event) {
  const {round, limit, turn, phase, seats} = state;
  if (before?.round !== round) {
    return [
      'เริ่มรอบที่ '+round+' ลูกเต๋าออก '+limit+' พยายามทำแต้มให้ใกล้ '+limit+' โดยไม่เกิน',
      'จากไพ่สามใบที่ได้รับ ให้เลือกหนึ่งใบวางด้านหน้า อีกสองใบเก็บไว้ในมือ'
    ];
  }
  const cues = [];
  if (event && event.action !== 'show') {
    const who = seatName(state, event.id);
    const player = seats.find(p=>p.id === event.id);
    const actions = {
      fold:'หมอบและออกจากรอบนี้', stay:'หยุดจั่ว',
      raise:'เกทับเป็น '+event.amount+' ชิป',
      call:event.amount ? 'ลงเพิ่ม '+event.amount+' ชิปเพื่อตาม' : 'ผ่านโดยไม่เพิ่มชิป'
    };
    if (event.action === 'hit') {
      const card = player.hand[player.hand.length-1];
      cues.push(who+' จั่วได้ '+(card === -1 ? 'ลบหนึ่ง' : card)+' วางต่อท้ายแถวไพ่เปิด');
    } else if (actions[event.action]) cues.push(who+' '+actions[event.action]);
  }
  if (before.phase === 'reveal' && phase !== 'reveal') {
    cues.push('ทุกคนเลือกครบแล้ว เปิดไพ่แถวหน้าพร้อมกัน');
  }
  if (phase === 'result' && before.phase !== phase) {
    const live = seats.filter(p=>!p.fold);
    const winners = seats.filter(p=>p.award>0);
    const sum = p=>p.hand.reduce((a,b)=>a+b,0);
    if (live.length === 1) cues.push('เหลือ '+seatName(state, live[0].id)+' คนเดียว รับกองกลาง '+state.pot+' ชิป');
    else {
      const ranked = live.filter(p=>sum(p)<=limit);
      let reason = 'ทุกมือเกินเพดาน จึงแบ่งกองกลาง';
      if (ranked.length) {
        const best = Math.max(...ranked.map(sum));
        const tied = ranked.filter(p=>sum(p)===best);
        reason = 'มือที่ดีที่สุดได้ '+best+' แต้ม';
        if (tied.length>1) reason += tied.some(p=>p.hand.length<winners[0].hand.length) ? ' ตัดสินด้วยจำนวนไพ่' : ' และจำนวนไพ่เท่ากัน';
      }
      cues.push(reason);
      cues.push(state.message.replaceAll(' · ',' และ '));
    }
  } else if (turn != null) {
    const next = 'ตา '+seatName(state, turn);
    if (phase !== before.phase) {
      const steps = {bet1:'เริ่มลงชิปรอบแรก',draw:'เริ่มช่วงจั่วไพ่ จะจั่วเพิ่มหรือหยุดก็ได้',bet2:'ลงชิปรอบสุดท้าย ก่อนเปิดไพ่ในมือ'};
      cues.push(steps[phase]+' '+next);
    } else if (cues.length) cues[cues.length-1] += ' ต่อไป'+next;
  }
  return cues;
}

const TableAnnouncer = (() => {
  const panel = document.getElementById('announcer');
  const caption = document.getElementById('commentary');
  const history = document.getElementById('event-list');
  const sound = document.getElementById('sound-toggle');
  const synth = window.speechSynthesis;
  synth?.getVoices();
  const pending = [];
  let running = false, stopped = false;
  let utterance = null;
  sound.addEventListener('click', ()=>{
    if (sound.dataset.muted === 'true' && utterance) synth?.cancel();
  });

  function lock(active) {
    for (const id of ['actions','own']) document.getElementById(id).inert = active;
    document.body.classList.toggle('narrating', active);
  }

  async function announce(line) {
    panel.hidden = false;
    caption.textContent = line;
    const item = document.createElement('li');
    item.textContent = line;
    history.prepend(item);
    if (history.children.length > 80) history.lastChild.remove();
    const delay = Math.max(4200, Math.min(8500, 900+line.length*105));
    const reading = new Promise(resolve=>setTimeout(resolve,delay));
    const thai = synth?.getVoices().find(v=>/^th(?:[-_]|$)/i.test(v.lang));
    if (thai && sound.dataset.muted !== 'true' && window.SpeechSynthesisUtterance) {
      await new Promise(resolve=>{
        const voice = new SpeechSynthesisUtterance(line);
        voice.voice = thai;
        voice.lang = 'th-TH';
        voice.rate = 0.9;
        utterance = voice;
        const watchdog = setTimeout(()=>{synth.cancel();resolve();}, delay+6500);
        voice.onend = voice.onerror = ()=>{clearTimeout(watchdog);resolve();};
        synth.speak(voice);
      });
      utterance = null;
    }
    await reading;
  }

  async function drain() {
    running = true;
    try {
      while (pending.length && !stopped) {
        const lines = pending.shift()();
        if (lines.length) lock(true);
        for (const line of lines) {
          if (stopped) break;
          await announce(line);
        }
      }
    } finally { running = false; lock(false); }
  }

  return {
    enqueue(update) {
      if (stopped) return;
      pending.push(update);
      if (!running) void drain();
    },
    stop() {
      stopped = true;
      pending.length = 0;
      if (utterance) synth?.cancel();
      lock(false);
    }
  };
})();

