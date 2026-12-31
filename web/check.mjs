// Optional Chromium smoke test for the packaged page and same-browser rooms.
// It uses the local tab transport and makes no public signalling requests.
import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
execFileSync(process.execPath,['web/build.mjs'],{env:{...process.env,DUST_TEST:'1'}});
const html=readFileSync('build/Dustwake.html','utf8');
const debug=readFileSync('build/test-Dustwake.html','utf8');
const executablePath=process.env.CHROMIUM;
const browser=await chromium.launch({
  ...(executablePath?{executablePath}:{channel:process.platform==='win32'?'msedge':'chrome'}),
  args:['--enable-unsafe-swiftshader']
});
try{
  const ctx=await browser.newContext({viewport:{width:840,height:494}});
  ctx.setDefaultTimeout(30000);
  const errors=[],requests=[];
  ctx.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
  ctx.on('request',r=>requests.push(r.url().slice(0,90)));
  await ctx.setOffline(true);
  const single=await ctx.newPage();
  await single.setContent(html);
  await single.click('#settings');
  await single.selectOption('#quality','fast');
  await single.click('#done');
  await single.click('#split');
  await single.click('#start');
  await single.waitForSelector('.countdown',{state:'hidden'});
  assert.equal(await single.locator('.viewport').count(),2);
  await single.waitForFunction(()=>parseInt(document.querySelector('.perf').innerText)>0);
  await single.keyboard.down('Enter');
  await single.waitForFunction(()=>parseInt(document.querySelectorAll('.ammo')[1].innerText)<26);
  await single.keyboard.up('Enter');
  assert.equal(await single.locator('.ammo').first().innerText(),'26');
  await single.keyboard.press('p');
  await single.click('#leave');
  await single.close();
  assert.deepEqual(requests,[]);
  console.log('OK  Offline production HTML, two views, FPS and independent controls');

  // This origin is fulfilled in memory. No listening port is needed.
  const url='http://127.0.0.1/dustwake-test';
  await ctx.route(url,r=>r.fulfill({body:debug,contentType:'text/html'}));
  await ctx.addInitScript(()=>{window.RTCPeerConnection=undefined});
  async function open(){
    const p=await ctx.newPage();
    await p.goto(url);
    await p.evaluate(()=>{lab.prefs.quality='fast';lab.prefs.mute=true});
    return p;
  }
  const host=await open(),guest=await open();
  await host.click('#host');
  const code=await host.textContent('#code');
  assert.equal(code.length,6);
  assert(await host.isDisabled('#start'));
  await guest.click('#join');
  await guest.fill('#joinCode',code.toLowerCase());
  await guest.click('#submit');
  await guest.waitForSelector('#seats');
  await host.waitForFunction(()=>lab.room.members[1]?.name==='Rookie 2');
  await host.click('[data-option=limit][data-value="5"]');
  await guest.waitForFunction(()=>document.querySelector('#config').textContent.includes('First to 5'));
  await host.click('#start');
  await guest.click('#deploy');
  await guest.waitForFunction(()=>lab.match.ready&&lab.match.state[0]>204);
  await guest.keyboard.down('w');
  await guest.keyboard.down('f');
  await host.waitForFunction(()=>lab.match.state[100]>=2&&lab.match.state[83]>-1540);
  await guest.keyboard.up('w');
  await guest.keyboard.up('f');

  // Finish with a deterministic duel on a clear lane. Only the host sets
  // the test positions. The shot originates from the guest's actual input.
  await host.evaluate(()=>{
    const w=lab.match.state;
    for(const p of [32,80]){
      w[p+1]=1900;w[p+2]=0;w[p+3]=p===32?600:1520;w.fill(0,p+4,p+7);
      w[p+8]=0;w[p+7]=p===32?24:100;w[p+10]=p===80?4:0;
    }
  });
  await guest.evaluate(()=>{lab.input.list[0].yaw=lab.input.list[0].pitch=0});
  await guest.keyboard.down('f');
  await host.waitForSelector('.results');
  await guest.waitForSelector('.results');
  await guest.keyboard.up('f');
  assert.equal(await guest.textContent('#title'),'Victory');
  assert.equal(await host.textContent('#title'),'Rookie 2 wins');
  const state=p=>p.evaluate(()=>Array.from(lab.match.state));
  assert.deepEqual(await state(host),await state(guest));
  await host.click('#return');
  await guest.waitForSelector('#seats');
  await host.click('#start');
  await guest.click('#deploy');
  await guest.waitForFunction(()=>lab.match.ready&&lab.match.state[0]>10);
  await guest.keyboard.press('p');
  await guest.click('#leave');
  await host.waitForFunction(()=>!lab.match&&lab.room.members[1]===null);
  assert(await host.isDisabled('#start'));
  await host.click('#exit');
  assert.deepEqual(errors,[]);
  console.log('OK  Lobby, movement, firing, winner, identical snapshots, rematch and disconnect');
}finally{await browser.close()}
