/* Painterly local motion. Canvas-only: no network, timers, or private clocks. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KangMotion = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const TAU = Math.PI * 2;
  let canvasFactory = null;
  const imageCache = new WeakMap();
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const fract = x => x - Math.floor(x);
  const hash = (n,s=0) => fract(Math.sin(n*127.1+s*311.7)*43758.5453123);
  const smooth = x => {x=clamp(x,0,1);return x*x*(3-2*x);};
  const aliases = {'638':'clouds','662':'wetland','248':'waterfall','231':'canal','659':'reeds','531':'coast','666':'sunflower'};
  const PRESETS = {
    clouds: {clouds:[[[.001,.346],[.125,.343],[.163,.362],[.219,.366],[.258,.368],[.298,.391],[.325,.429],[.334,.473],[.352,.512],[.339,.524],[.279,.530],[.220,.526],[.160,.535],[.090,.530],[.001,.542]],[[.001,.195],[.172,.218],[.202,.242],[.248,.243],[.292,.250],[.333,.270],[.349,.300],[.359,.315],[.344,.326],[.293,.312],[.253,.325],[.221,.334],[.207,.323],[.178,.296],[.160,.298],[.148,.334],[.001,.326]],[[.501,.349],[.516,.366],[.523,.391],[.550,.413],[.573,.450],[.598,.472],[.594,.488],[.575,.506],[.558,.488],[.548,.459],[.527,.435],[.511,.410],[.487,.396],[.477,.383]],[[.657,.055],[.754,.039],[.805,.044],[.865,.077],[.927,.068],[.990,.081],[.993,.132],[.924,.134],[.873,.118],[.839,.109],[.817,.091],[.766,.084],[.700,.105],[.650,.123]]], birds:{count:4, y:.08, spread:.045, speed:.047, color:'#263c54'}},
    wetland: {water:[[[0,.59],[.17,.57],[.25,.53],[.30,.52],[.36,.56],[.43,.59],[.54,.64],[.67,.67],[.78,.68],[1,.70],[1,.77],[.90,.77],[.80,.75],[.62,.73],[.51,.69],[.37,.64],[.23,.60],[.17,.61],[0,.64]]], wind:[[[0,.82],[.15,.79],[.29,.80],[.50,.85],[.65,.88],[.78,.93],[.77,.99],[0,.99]]], birds:{count:5,y:.09,spread:.05,speed:.055,color:'#35454b'}, waterAmplitude:4.8},
    waterfall: {water:[[[.46,.66],[.53,.63],[.56,.65],[.53,.70],[.58,.75],[.60,.80],[.73,.87],[.91,.94],[.99,.97],[.99,1],[.50,1],[.35,.91],[.29,.84],[.34,.77],[.43,.74]]], fall:[[[.393,.390],[.408,.398],[.416,.411],[.423,.557],[.415,.557],[.411,.427],[.404,.409],[.391,.399]],[[.421,.396],[.431,.398],[.438,.414],[.439,.555],[.431,.557],[.430,.429],[.425,.409]],[[.438,.397],[.448,.402],[.454,.422],[.459,.542],[.450,.544],[.447,.430],[.443,.409]]], waterColorFilter:true, waterAmplitude:5.0},
    canal: {water:[[[.427,.584],[.585,.584],[.595,.615],[.565,.632],[.444,.632],[.373,.644],[.35,.63],[.39,.605]],[[.373,.658],[.598,.646],[.76,.672],[.995,.683],[.995,.803],[.769,.806],[.596,.8],[.405,.79],[.374,.764]],[[.285,.838],[.375,.811],[.57,.824],[.78,.831],[.997,.83],[.997,.995],[.293,.995]]], wind:[[[.29,.07],[.42,.10],[.49,.25],[.42,.43],[.34,.44],[.27,.33]]], waterAmplitude:6.2},
    reeds: {wind:[[[0,.465],[.47,.465],[.74,.474],[1,.46],[1,.89],[.77,.89],[.77,.99],[0,.99]]], reeds:true, windAmplitude:8.0},
    coast: {water:[[[.008,.285],[.325,.285],[.347,.305],[.402,.324],[.399,.355],[.447,.388],[.379,.402],[.329,.453],[.318,.493],[.250,.536],[.195,.555],[.193,.604],[.133,.622],[.108,.683],[.008,.705]],[[.008,.720],[.091,.720],[.098,.745],[.089,.769],[.052,.788],[.008,.819]],[[.554,.573],[.586,.574],[.604,.586],[.661,.590],[.643,.608],[.613,.615],[.578,.622],[.563,.610]]], waterAmplitude:6.8, surf:true, birds:{count:3,y:.12,spread:.028,speed:.041,color:'#516976'}},
    sunflower: {clouds:[[[0,0],[1,0],[1,.25],[0,.25]]], wind:[[[0,.41],[.33,.42],[.36,.47],[.35,.63],[.35,.99],[0,.99]],[[.62,.43],[1,.42],[1,.88],[.79,.88],[.79,.99],[.62,.99],[.62,.75],[.62,.52]]], windAmplitude:4.6},
    ginkgo: {leaves:{count:34,style:'ginkgo',seed:42}, wind:[[[.17,.04],[.40,.02],[.40,.23],[.30,.28],[.18,.23]],[[.52,.02],[.91,.03],[.92,.25],[.72,.31],[.63,.20]]],windAmplitude:2.2},
    path: {leaves:{count:8,style:'small',seed:19}, wind:[[[0,.04],[.30,.02],[.44,.18],[.43,.39],[.36,.40],[.23,.25],[0,.22]]],windAmplitude:2.5},
    mountain: {fieldWind:true},
    none: {}
  };

  function newCanvas(w,h) {
    let c;
    if (canvasFactory) c=canvasFactory(w,h);
    else if (typeof document!=='undefined') {c=document.createElement('canvas');c.width=w;c.height=h;}
    else if (typeof OffscreenCanvas!=='undefined') c=new OffscreenCanvas(w,h);
    else throw new Error('KangMotion requires a Canvas factory outside a browser.');
    return c;
  }
  function polyPath(c,regions,w,h) {
    c.beginPath();
    for(const p of regions||[]) {
      if (!p.length) continue;
      c.moveTo(p[0][0]*w,p[0][1]*h);
      for(let i=1;i<p.length;i++)c.lineTo(p[i][0]*w,p[i][1]*h);
      c.closePath();
    }
  }
  function pointInside(x,y,regions) {
    for(const p of regions||[]) {
      let inside=false;
      for(let i=0,j=p.length-1;i<p.length;j=i++) {
        const a=p[i],b=p[j];
        if(((a[1]>y)!==(b[1]>y)) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) inside=!inside;
      }
      if(inside)return true;
    }
    return false;
  }
  function bounds(regions,w,h) {
    const pts=regions.flat();
    return {x:Math.min(...pts.map(p=>p[0]))*w,y:Math.min(...pts.map(p=>p[1]))*h,
      x2:Math.max(...pts.map(p=>p[0]))*w,y2:Math.max(...pts.map(p=>p[1]))*h};
  }
  function getEntry(source,type,w,h,video) {
    let record=imageCache.get(source);
    if(!record){record={};imageCache.set(source,record);}
    const key=type+':'+w+':'+h;
    if(!record[key]) {
      const base=newCanvas(w,h), fx=newCanvas(w,h);
      record[key]={base,bc:base.getContext('2d'),fx,fc:fx.getContext('2d'),masks:{},w,h};
      record[key].bc.drawImage(source,0,0,w,h);
    } else if(video) record[key].bc.drawImage(source,0,0,w,h);
    return record[key];
  }
  function maskFor(entry,name,regions,colorFilter) {
    const signature=name+':'+JSON.stringify(regions)+':'+!!colorFilter;
    if(entry.masks[signature])return entry.masks[signature];
    const c=newCanvas(entry.w,entry.h),mc=c.getContext('2d');
    mc.fillStyle='#fff';polyPath(mc,regions,entry.w,entry.h);mc.fill();
    if(colorFilter) {
      try {
        const pixels=entry.bc.getImageData(0,0,entry.w,entry.h), mask=mc.getImageData(0,0,entry.w,entry.h);
        for(let i=0;i<mask.data.length;i+=4) {
          if(!mask.data[i+3])continue;
          const r=pixels.data[i],g=pixels.data[i+1],b=pixels.data[i+2];
          // Cold, light water paint remains; warm stones and dark banks do not.
          const brightness=Math.max(r,g,b), cool=b-r;
          mask.data[i+3]=Math.round(mask.data[i+3]*smooth((brightness-88)/75)*smooth((cool+2)/15));
        }
        mc.putImageData(mask,0,0);
      } catch(_) { /* Polygon is a safe fallback for tainted external images. */ }
    }
    entry.masks[signature]=c;return c;
  }
  function resetFx(entry) { const c=entry.fc;c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';c.clearRect(0,0,entry.w,entry.h);return c; }
  function compositeFx(ctx,entry,mask,alpha=1) {
    const c=entry.fc;c.globalAlpha=1;c.globalCompositeOperation='destination-in';c.drawImage(mask,0,0);
    c.globalCompositeOperation='source-over';ctx.save();ctx.globalAlpha=alpha;ctx.drawImage(entry.fx,0,0);ctx.restore();
  }
  function ripple(ctx,entry,regions,t,amount,options={}) {
    if(!regions||!regions.length||amount<=0)return;
    const {w,h}=entry,b=bounds(regions,w,h),c=resetFx(entry);
    const amp=(options.amplitude||4)*amount*(w/1000);
    const step=3;
    for(let y=Math.max(0,Math.floor(b.y));y<Math.min(h,b.y2+step);y+=step) {
      const perspective=.35+.65*(y/h);
      const shift=(Math.sin(y*.105-t*2.0)+.42*Math.sin(y*.047+t*1.17))*amp*perspective;
      c.drawImage(entry.base,0,y,w,Math.min(step+1,h-y),shift,y,w,Math.min(step+1,h-y));
    }
    // Broken, translucent strokes travel across the painted reflection.
    c.lineCap='round';
    for(let i=0;i<95;i++) {
      const y=fract(hash(i,7)+t*.007)*h;
      const x=fract(hash(i,17)+t*.009*(.4+y/h))*w;
      if(!pointInside(x/w,y/h,regions))continue;
      const wave=Math.sin(t*1.8+i*2.3);
      c.strokeStyle=options.surf?'rgba(226,239,239,0.27)':'rgba(232,235,212,0.17)';
      c.lineWidth=(.6+hash(i,8)*1.1)*amount;
      c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+7,y+wave,x+12+hash(i,9)*16,y+.5*wave);c.stroke();
    }
    compositeFx(ctx,entry,maskFor(entry,'water',regions,options.colorFilter),1);
  }
  function wind(ctx,entry,regions,t,amount,amplitude=4) {
    if(!regions||!regions.length||amount<=0)return;
    const {w,h}=entry,b=bounds(regions,w,h),c=resetFx(entry);
    const startY=Math.max(0,Math.floor(b.y)),len=Math.min(h,b.y2)-startY;
    const step=10,amp=amplitude*amount*w/1000;
    for(let x=Math.max(0,Math.floor(b.x)-step);x<Math.min(w,b.x2+step);x+=step) {
      const bend=(Math.sin(t*1.35-x*.016)+.35*Math.sin(t*.77+x*.024))*amp;
      const shear=bend/Math.max(1,len);
      c.save();c.transform(1,0,-shear,1,shear*(startY+len),0);
      c.drawImage(entry.base,x,startY,Math.min(step+2,w-x),len,x,startY,Math.min(step+2,w-x),len);
      c.restore();
    }
    compositeFx(ctx,entry,maskFor(entry,'wind',regions,false));
  }
  function driftClouds(ctx,entry,regions,t,amount) {
    if(!regions||!regions.length||amount<=0)return;
    const {w,h}=entry,c=resetFx(entry);
    const dx=(Math.sin(t*.16)*12+t*.22)*amount*w/1000;
    const dy=Math.sin(t*.21)*1.6*amount;
    c.drawImage(entry.base,3,3,w-6,h-6,dx-3,dy-3,w+6,h+6);
    compositeFx(ctx,entry,maskFor(entry,'cloud',regions,false),.82);
  }
  function waterfall(ctx,entry,regions,t,amount) {
    if(!regions||!regions.length||amount<=0)return;
    const {w,h}=entry,c=resetFx(entry),b=bounds(regions,w,h);
    c.lineCap='round';
    for(let i=0;i<44;i++) {
      const x=b.x+(b.x2-b.x)*hash(i,13);
      const y=b.y+fract(t*(.48+hash(i,4)*.4)+hash(i,19))*(b.y2-b.y);
      const length=(7+hash(i,5)*16)*amount;
      c.strokeStyle=i%3?'rgba(234,245,247,0.65)':'rgba(108,166,190,0.54)';
      c.lineWidth=(.65+hash(i,8)*1.2)*amount;
      c.beginPath();c.moveTo(x,y);c.lineTo(x+Math.sin(i+t)*.5,y+length);c.stroke();
    }
    compositeFx(ctx,entry,maskFor(entry,'fall',regions,false));
    // Paint-like spray remains close to the foot of the existing waterfall.
    ctx.save();ctx.fillStyle='rgba(215,232,231,0.18)';
    for(let i=0;i<17;i++) {
      const p=fract(t*.55+hash(i,21));
      const x=(.427+(.5-hash(i,22))*.046*p)*w,y=(.557-p*.022)*h;
      ctx.globalAlpha=(1-p)*.6*amount;ctx.beginPath();ctx.ellipse(x,y,1.2+2*p,.5+p,0,0,TAU);ctx.fill();
    }ctx.restore();
  }
  function streamFoam(ctx,entry,regions,t,amount) {
    if(!regions||!regions.length||amount<=0)return;
    const {w,h}=entry,c=resetFx(entry);
    for(let i=0;i<60;i++) {
      const p=fract(t*(.07+hash(i,6)*.055)+hash(i,14));
      const y=.665+.36*p;
      const center=.515+.25*p*p-.09*Math.sin(p*4.8);
      const x=center+(hash(i,3)-.5)*(.02+.27*p);
      const len=2+p*11;
      c.strokeStyle='rgba(228,246,248,'+(.25+hash(i,5)*.3)+')';c.lineWidth=(.7+p*1.7)*amount;c.lineCap='round';
      c.beginPath();c.moveTo(x*w,y*h);c.quadraticCurveTo(x*w+2,y*h+len*.4,x*w+len*.4,y*h+len);c.stroke();
    }
    compositeFx(ctx,entry,maskFor(entry,'water',regions,true));
  }
  function birds(ctx,w,h,t,amount,config) {
    if(!config||amount<=0)return;
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    for(let i=0;i<config.count;i++) {
      const p=fract(t*config.speed+.17-i*.042);
      const x=(-.08+p*1.16)*w;
      const y=(config.y+Math.sin(t*.24+i*.83)*config.spread*.35+(i%3)*config.spread*.24)*h;
      const scale=(.7+hash(i,5)*.5)*amount*w/1000;
      const wing=(3.8*Math.sin(t*7.4+i*1.8)+1.2)*scale;
      ctx.globalAlpha=.7*smooth(p/.1)*smooth((1-p)/.1);
      ctx.strokeStyle=config.color||'#364a48';ctx.lineWidth=1.55*scale;
      ctx.beginPath();ctx.moveTo(x-7*scale,y-wing);ctx.quadraticCurveTo(x-3*scale,y-wing*.7,x,y+1*scale);
      ctx.quadraticCurveTo(x+3*scale,y-wing*.7,x+7*scale,y-wing);ctx.stroke();
      ctx.fillStyle=config.color||'#364a48';ctx.beginPath();ctx.ellipse(x,y+.6*scale,1.45*scale,.8*scale,.1,0,TAU);ctx.fill();
    }ctx.restore();
  }
  function leafShape(ctx,size,style,color) {
    ctx.fillStyle=color;
    ctx.beginPath();
    if(style==='ginkgo') {
      ctx.moveTo(0,size*.45);ctx.quadraticCurveTo(-size*.25,size*.02,-size*.65,-size*.25);
      ctx.quadraticCurveTo(-size*.58,-size*.66,-size*.20,-size*.62);ctx.lineTo(0,-size*.44);
      ctx.lineTo(size*.18,-size*.64);ctx.quadraticCurveTo(size*.57,-size*.65,size*.66,-size*.22);
      ctx.quadraticCurveTo(size*.3,.03*size,0,size*.45);ctx.fill();
      ctx.strokeStyle='rgba(132,102,21,.37)';ctx.lineWidth=.55;
      for(let j=-2;j<=2;j++){ctx.beginPath();ctx.moveTo(0,size*.4);ctx.lineTo(j*size*.2,-size*.42);ctx.stroke();}
    } else {
      ctx.moveTo(0,size*.65);ctx.quadraticCurveTo(-size*.55,-size*.2,0,-size*.6);ctx.quadraticCurveTo(size*.65,-size*.25,0,size*.65);ctx.fill();
    }
  }
  function leaves(ctx,w,h,t,amount,config) {
    if(!config||amount<=0)return;
    const seed=config.seed||1;
    for(let i=0;i<config.count;i++) {
      const life=8+hash(i,seed)*7,p=fract(t/life+hash(i,seed+1));
      const x=(.12+.80*hash(i,seed+2)+.065*Math.sin(t*.7+i)+p*.035)*w;
      const y=(-.08+p*1.16)*h;
      const size=(config.style==='ginkgo' ? 6+hash(i,seed+3)*8 : 4.5+hash(i,seed+3)*6.5)*(w/1000)*amount;
      const rot=t*(.8+hash(i,seed+4)*1.2)+i;
      const colors=config.style==='ginkgo'?['#d7ad20','#e8c13c','#f4d85a','#b59927','#decf56']:['#a89e36','#b2ac4b','#8b9639','#b5a44b'];
      ctx.save();ctx.translate(x,y);ctx.rotate(rot);ctx.scale(.45+.55*Math.abs(Math.sin(t*.9+i)),1);
      ctx.globalAlpha=.84*smooth(p/.08)*smooth((1-p)/.12);
      leafShape(ctx,size,config.style,colors[i%colors.length]);ctx.restore();
    }
  }
  function reedStrokes(ctx,w,h,t,amount,regions) {
    if(amount<=0)return;
    ctx.save();polyPath(ctx,regions,w,h);ctx.clip();ctx.lineCap='round';
    for(let i=0;i<84;i++) {
      const x=hash(i,31)*w,y=(.57+hash(i,32)*.43)*h;
      const length=(18+hash(i,33)*57)*(w/1000),bend=(16+11*Math.sin(t*1.45-x*.012))*amount;
      ctx.strokeStyle=i%3?'rgba(224,189,111,.32)':'rgba(246,222,160,.39)';ctx.lineWidth=.8+hash(i,34);
      ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+bend*.3,y-length*.5,x+bend,y-length);ctx.stroke();
      ctx.strokeStyle='rgba(238,218,177,.46)';ctx.lineWidth=1.4;
      ctx.beginPath();ctx.moveTo(x+bend,y-length);ctx.lineTo(x+bend+2,y-length-5);ctx.stroke();
    }ctx.restore();
  }
  function fieldStrokes(ctx,w,h,t,amount) {
    if(amount<=0)return;
    ctx.save();ctx.lineCap='round';
    for(let i=0;i<50;i++) {
      const x=(.05+.88*hash(i,41))*w,y=(.80+.16*hash(i,42))*h;
      // Leave the diagonal road and the signature undisturbed.
      if(x/w>.57&&x/w<.87)continue;
      const len=3+hash(i,43)*7,bend=Math.sin(t*1.8+x*.021)*2.1*amount;
      ctx.strokeStyle='rgba(172,191,73,.20)';ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+bend*.5,y-len*.5,x+bend,y-len);ctx.stroke();
    }ctx.restore();
  }
  function renderArtwork(ctx,source,art,localTime,duration,opts={}) {
    const width=opts.width||ctx.canvas.width,height=opts.height||ctx.canvas.height;
    ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.fillStyle='#000';ctx.fillRect(0,0,width,height);
    const sw=source&&(source.videoWidth||source.naturalWidth||source.width), sh=source&&(source.videoHeight||source.naturalHeight||source.height);
    if(!source||!sw||!sh){ctx.restore();return;}
    const raw=art&&art.motion&&art.motion.type || art&&art.id || 'none';
    const type=aliases[String(raw)]||String(raw), preset=PRESETS[type]||PRESETS.none;
    const custom=art&&art.motion||{},config=Object.assign({},preset,custom);
    const t=clamp(Number.isFinite(localTime)?localTime:0,0,Math.max(0,duration||1));
    const amount=type==='none'?0:clamp(Number.isFinite(opts.motionAmount)?opts.motionAmount:1,0,1.8);
    const preferred=Number.isFinite(opts.workingWidth)?opts.workingWidth:Math.min(width*.96,height*.96*sw/sh);
    const w=Math.max(480,Math.min(1000,Math.round(preferred/16)*16)),h=Math.round(w*sh/sw),scale=Math.min(width*.96/w,height*.96/h);
    const video=!!opts.sourceIsVideo;
    const progress=smooth(t/Math.max(1,duration||15)),zoom=(video||type==='none'||amount===0||opts.camera===false)?1:1+.045*progress*amount;
    const boxW=w*scale,boxH=h*scale;
    ctx.translate((width-boxW)/2,(height-boxH)/2);ctx.scale(scale,scale);
    ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
    ctx.translate(w/2,h/2);ctx.scale(zoom,zoom);ctx.translate(-w/2,-h/2);
    let entry;
    if(!video&&amount>0&&(config.water||config.wind||config.clouds||config.fall))entry=getEntry(source,type,w,h,false);
    ctx.drawImage(source,0,0,w,h);
    if(amount>0) {
      if(entry) {
        driftClouds(ctx,entry,config.clouds,t,amount);
        ripple(ctx,entry,config.water,t,amount,{amplitude:config.waterAmplitude,colorFilter:config.waterColorFilter,surf:config.surf});
        wind(ctx,entry,config.wind,t,amount,config.windAmplitude);
        waterfall(ctx,entry,config.fall,t,amount);
        if(type==='waterfall')streamFoam(ctx,entry,config.water,t,amount);
      }
      if(config.reeds)reedStrokes(ctx,w,h,t,amount,config.wind);
      if(config.fieldWind)fieldStrokes(ctx,w,h,t,amount);
      birds(ctx,w,h,t,amount,config.birds);
      leaves(ctx,w,h,t,amount,config.leaves);
    }
    ctx.restore();
  }
  return {renderArtwork,setCanvasFactory(fn){canvasFactory=fn;},presets:PRESETS,version:'1.0.0',pointInside};
});
