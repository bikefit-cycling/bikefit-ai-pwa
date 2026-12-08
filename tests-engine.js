/* Test rapidi: node tests-engine.js */
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const context={Date,Math,Number};context.window=context;context.globalThis=context;vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname+'/biomechanics.js','utf8'),context);
const E=context.BikeFitEngine;
const rider={id:'r1',height:178,inseam:830,feet:{right:{length:270,mtp1:195,mtp5:190,width:102},left:{length:268,mtp1:194,mtp5:189,width:101}}};
const bike={id:'b1',stack:560,reach:390,stem:100,stemAngle:-6,seatAngle:73,headAngle:72};
const result=E.compute(rider,bike,{saddle:730,setback:55,drop:70,reach:510});
assert.strictEqual(result.saddleHeight.value,733);
assert.strictEqual(result.saddleHeight.deltaFromCurrent,3);
assert.strictEqual(result.completeness,100);
assert.strictEqual(E.cleatReference(rider.feet.right).firstMTPFromToe,75);
assert.strictEqual(E.angle({x:0,y:0},{x:1,y:0},{x:1,y:1}),90);
assert.strictEqual(E.compute({inseam:0},{},{}).saddleHeight.value,null);
assert.strictEqual(E.videoQuality({fps:60,sideView:true,fullBody:true,cameraStable:true,scaleVisible:true}).ready,true);
console.log('BikeFit AI engine tests: PASS (7 assertions)');
