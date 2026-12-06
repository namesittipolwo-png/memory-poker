'use strict';

// Presentation only: the engine has already rolled the die and drawn each card.
window.animateTable = (() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const flights = new Map();
  let round = null;
  let throwAnimation = null;

  function stopMotion() {
    for (const flight of flights.values()) flight.stop?.();
    flights.clear();
    throwAnimation?.cancel();
    throwAnimation = null;
  }

  reduced.addEventListener('change', stopMotion);
  window.addEventListener('resize', stopMotion);
  document.addEventListener('scroll', stopMotion, {capture:true, passive:true});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopMotion();
  });

  function rollDie(limit) {
    const die = document.getElementById('die');
    if (!die) return;
    const distance = Math.min(108, innerWidth * .17);
    const pose = (x,y,tilt,spin,scale) =>
      `perspective(600px) translate(${x}px,${y}px) rotateZ(${tilt}deg) rotateY(${spin}deg) scale(${scale})`;
    throwAnimation = die.animate([
      {offset:0, transform:pose(-distance,-36,-95,-250,.62), opacity:0},
      {offset:.16, transform:pose(-distance*.72,-49,-62,-182,.85), opacity:1},
      {offset:.46, transform:pose(-distance*.26,3,17,-48,1.04)},
      {offset:.64, transform:pose(-7,-15,-12,20,.98)},
      {offset:.8, transform:pose(3,2,5,-8,1.02)},
      {offset:1, transform:pose(0,0,0,0,1)}
    ], {duration:730, easing:'linear'});
    // Cycle only the painted face. Assistive technology keeps reading the result.
    const result = document.getElementById('limit');
    if (!result) return;
    const art = document.createElement('span');
    const type = getComputedStyle(result);
    Object.assign(art.style, {
      position:'absolute', inset:'0', display:'grid', placeItems:'center',
      color:type.color, font:type.font, pointerEvents:'none'
    });
    art.setAttribute('aria-hidden','true');
    die.append(art);
    const hidden = result.animate([{opacity:0},{opacity:0}], {duration:510});
    const start = performance.now();
    let frame;
    function restore() {
      cancelAnimationFrame(frame);
      hidden.cancel();
      art.remove();
    }
    function tumble(time) {
      const elapsed = Math.max(0,time-start);
      if (elapsed >= 510) { restore(); return; }
      art.textContent = 5 + (limit-5+3*Math.floor(elapsed/80)+1)%8;
      frame = requestAnimationFrame(tumble);
    }
    throwAnimation.oncancel = restore;
    tumble(start);
  }

  // A fixed overlay crosses the table rim even when a hand has overflow clipping.
  // The original card stays in layout, retaining its focus and hit target.
  function playFlight(flight, target, deck) {
    const elapsed = performance.now() - flight.start;
    if (elapsed >= flight.duration || flight.target === target) return;
    flight.stop?.();
    const destination = target.getBoundingClientRect();
    const origin = flight.flip ? destination : deck.getBoundingClientRect();
    if (!destination.width || !origin.width) return;
    const dx = origin.x - destination.x + (origin.width - destination.width) / 2;
    const dy = origin.y - destination.y + (origin.height - destination.height) / 2;
    const card = document.createElement('div');
    card.setAttribute('aria-hidden','true');
    Object.assign(card.style, {
      position:'fixed', left:destination.x+'px', top:destination.y+'px',
      width:destination.width+'px', height:destination.height+'px', zIndex:'20',
      pointerEvents:'none', perspective:'400px'
    });
    const back = document.createElement('div');
    const face = document.createElement('div');
    const style = getComputedStyle(target);
    for (const side of [back,face]) {
      Object.assign(side.style, {
        position:'absolute', inset:'0', display:'grid', placeItems:'center',
        boxSizing:'border-box', borderRadius:style.borderRadius,
        backfaceVisibility:'hidden', boxShadow:'0 3px 7px #142d282b'
      });
      card.append(side);
    }
    back.textContent = '◇';
    Object.assign(back.style, {
      color:'#cee2b8', border:'2px solid #cbdcb9', font:'24px Georgia,serif',
      background:'repeating-linear-gradient(45deg,#25483d 0 3px,#2e5345 3px 5px)'
    });
    face.textContent = flight.value === -1 ? '−1' : String(flight.value);
    Object.assign(face.style, {
      background:style.backgroundColor, border:style.border, color:style.color,
      fontFamily:style.fontFamily, fontSize:style.fontSize, fontWeight:style.fontWeight
    });
    if (flight.value === null) face.remove();
    document.body.append(card);

    const timing = {duration:flight.duration, delay:-elapsed, fill:'both'};
    const moving = flight.flip
      ? [{transform:'none'}, {transform:'translateY(-4px)',offset:.5}, {transform:'none'}]
      : [
        {transform:`translate(${dx}px,${dy}px) scale(.75) rotate(-12deg)`,opacity:0},
        {transform:`translate(${dx*.92}px,${dy*.92-8}px) scale(.8) rotate(-10deg)`,opacity:1,offset:.12},
        {transform:`translate(${dx*.24}px,${dy*.24-13}px) rotate(5deg)`,offset:.65},
        {transform:'none'}
      ];
    const travel = card.animate(moving, timing);
    const conceal = target.animate([{opacity:0},{opacity:0}], timing);
    const animations = [travel, conceal];
    if (face.isConnected) {
      for (const [side,from,to] of [[back,0,-180],[face,180,0]]) {
        const initial = 'rotateY('+from+'deg)';
        animations.push(side.animate([
          {transform:initial}, {transform:initial,offset:flight.flip ? .05 : .5},
          {transform:'rotateY('+to+'deg)'}
        ], timing));
      }
    }
    flight.target = target;
    flight.stop = () => {
      travel.onfinish = null;
      for (const animation of animations) animation.cancel();
      card.remove();
    };
    travel.onfinish = () => {
      flight.stop();
      flights.delete(flight.key);
    };
  }

  return function animateTable(previous, state) {
    const deck = document.getElementById('deck');
    if (!deck || reduced.matches || !Element.prototype.animate) return;
    const fresh = state.round !== round;
    if (fresh) {
      stopMotion();
      round = state.round;
      rollDie(state.limit);
    }
    const now = performance.now();
    const liveSeats = state.seats.filter(seat=>seat.hand.length);
    const targets = document.querySelectorAll('.card[data-seat][data-index]');
    for (const target of targets) {
      const id = Number(target.dataset.seat);
      const i = Number(target.dataset.index);
      const key = id+':'+i;
      const seat = state.seats.find(p=>p.id===id);
      if (!seat) continue;
      const before = previous?.seats.find(p=>p.id===id)?.hand;
      const added = fresh || !before || i >= before.length;
      const flip = !added && before[i] === null && seat.hand[i] !== null;
      if (added || flip) {
        flights.get(key)?.stop?.();
        const order = i*liveSeats.length + liveSeats.indexOf(seat);
        const delay = fresh ? 380 + order*55 : 0;
        flights.set(key, {key,start:now+delay,duration:flip?340:460,flip,value:seat.hand[i]});
      }
      const flight = flights.get(key);
      if (flight) playFlight(flight,target,deck);
    }
  };
})();
