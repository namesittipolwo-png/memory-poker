'use strict';
class Table {
  constructor(ids, names=new Map()) {
    this.seats = ids.map(id => ({id, name:names.get(id)||'', chips:30}));
    this.first = Math.floor(Math.random()*ids.length);
    this.round = 0;
    this.next();
  }
  order(start=this.first) {
    return this.seats.slice(start).concat(this.seats.slice(0,start));
  }
  next() {
    if(this.round) {
      if(this.phase!=='result' || this.seats.filter(p=>p.chips>0).length<2)return;
      this.first=this.seats.indexOf(this.order((this.first+1)%this.seats.length).find(p=>p.chips>0));
    }
    this.round++;
    this.limit=5+Math.floor(Math.random()*8);
    this.deck=Array(7).fill(-1);
    for(let n=1;n<=7;n++) this.deck.push(...Array(8-n).fill(n));
    for(let i=this.deck.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [this.deck[i],this.deck[j]]=[this.deck[j],this.deck[i]];
    }
    const live=this.order().filter(p=>p.chips>0);
    this.ante=Math.min(1+Math.floor((this.round-1)/10),...live.map(p=>p.chips));
    this.pot=0; this.phase='reveal'; this.message=''; this.turn=null;
    for(const p of this.seats)Object.assign(p,{fold:p.chips===0,hand:[],open:-1,paid:0,done:false,award:0});
    for(const p of live){p.chips-=this.ante;this.pot+=this.ante;}
    for(let i=0;i<3;i++)for(const p of live)p.hand.push(this.deck.pop());
  }
  live(){return this.order().filter(p=>!p.fold);}
  begin(phase){
    this.phase=phase;
    const live=this.live();
    for(const p of live){p.done=false;p.paid=0;}
    this.price=0;this.cap=Math.min(...live.map(p=>p.chips));
    this.turn=live[0].id;
    if(phase!=='draw' && !this.cap)this.advancePhase();
  }
  advancePhase(){
    if(this.phase==='bet1')this.begin('draw');
    else if(this.phase==='draw')this.begin('bet2');
    else this.settle();
  }
  act(id,action,value){
    const p=this.seats.find(p=>p.id===id);
    if(!p || p.fold || this.phase==='result')return;
    if(this.phase==='reveal'){
      if(action!=='show'||p.open!==-1||!Number.isInteger(value)||value<0||value>2)return;
      p.open=value;
      if(this.live().every(p=>p.open>=0))this.begin('bet1');
      return true;
    }
    if(id!==this.turn)return;
    if(this.phase==='draw'){
      if(action==='hit' && this.deck.length)p.hand.push(this.deck.pop());
      else if(action==='stay')p.done=true;
      else return;
      if(!this.deck.length){this.advancePhase();return true;}
    }else if(action==='fold')p.fold=true;
    else{
      if(action==='raise'){
        if(!Number.isInteger(value)||value<=this.price||value>this.cap)return;
        this.price=value;
        for(const q of this.live())q.done=false;
      }else if(action!=='call')return;
      const cost=this.price-p.paid;
      p.chips-=cost;this.pot+=cost;p.paid=this.price;p.done=true;
    }
    if(this.live().length===1){this.settle();return true;}
    const next=this.order((this.seats.indexOf(p)+1)%this.seats.length).find(q=>!q.fold&&!q.done);
    if(next)this.turn=next.id;else this.advancePhase();
    return true;
  }
  settle(){
    this.phase='result';this.turn=null;
    const live=this.live(),total=p=>p.hand.reduce((a,b)=>a+b,0);
    const legal=live.filter(p=>total(p)<=this.limit);
    let winners=live;
    if(legal.length){
      const best=Math.max(...legal.map(total));
      const closest=legal.filter(p=>total(p)===best);
      const length=Math.max(...closest.map(p=>p.hand.length));
      winners=closest.filter(p=>p.hand.length===length);
    }
    winners.forEach((p,i)=>{p.award=Math.floor(this.pot/winners.length)+Number(i<this.pot%winners.length);p.chips+=p.award;});
    this.message=winners.map(p=>(p.name||'ผู้เล่น '+p.id)+' ได้ '+p.award+' ชิป').join(' · ');
  }
  view(id){
    const {round,phase,turn,limit,pot,ante,cap,price,message}=this;
    return {round,phase,turn,limit,pot,ante,cap,price,message,id,seats:this.seats.map(p=>({
      ...p,open:phase==='reveal'&&p.id!==id?-1:p.open,
      hand:p.hand.map((v,i)=>p.id===id || i>=3 || (phase!=='reveal'&&i===p.open) || (phase==='result'&&!p.fold&&this.live().length>1)?v:null)
    }))};
  }
}

