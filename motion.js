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
    ], {duration:1250, easing:'linear'});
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
    const origin = flight.origin ?? (flight.flip ? destination : deck.getBoundingClientRect());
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
    if (flight.origin && !flight.flip && flight.value !== null) back.remove();
    document.body.append(card);

    const timing = {duration:flight.duration, delay:-elapsed, fill:'both'};
    // A selected card starts at its previous place in the private hand.
    // An already-visible face stays face up throughout that slide.
    const moving = flight.origin
      ? [
        {transform:`translate(${dx}px,${dy}px) scale(${origin.width/destination.width})`},
        {transform:`translate(${dx*.45}px,${dy*.45-4}px) rotate(2deg)`,offset:.5},
        {transform:'none'}
      ]
      : flight.flip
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
    if (face.isConnected && back.isConnected) {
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

  return function animateTable(previous, state, previousRects) {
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
      const priorSeat = previous?.seats.find(p=>p.id===id);
      const before = priorSeat?.hand;
      const added = fresh || !before || i >= before.length;
      const flip = !added && before[i] === null && seat.hand[i] !== null;
      // Only a published open index moves cards out of the private row. Peers
      // receive open = -1 until the simultaneous reveal is complete.
      const rearranged = !added && seat.open >= 0 && seat.open !== priorSeat.open;
      let origin = rearranged ? previousRects?.get(key) : undefined;
      if (origin) {
        const dest = target.getBoundingClientRect();
        if (!origin.width || !dest.width ||
          (Math.abs(origin.x-dest.x)<1 && Math.abs(origin.y-dest.y)<1 &&
           Math.abs(origin.width-dest.width)<1)) origin = undefined;
      }
      if (added || flip || origin) {
        flights.get(key)?.stop?.();
        const order = i*liveSeats.length + liveSeats.indexOf(seat);
        const delay = fresh ? 1600 + order*150 : 0;
        flights.set(key, {key,start:now+delay,duration:origin?780:flip?650:850,origin,flip,value:seat.hand[i]});
      }
      const flight = flights.get(key);
      if (flight) playFlight(flight,target,deck);
    }
  };
})();

