import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const script = readFileSync(new URL('../apps/web/public/sw.js', import.meta.url), 'utf8');
const origin = 'https://store.example';
const js = () => new Response('ready', {headers:{'Content-Type':'text/javascript'}});

function browser(fetch, cache = {}) {
  let listener;
  runInNewContext(script, {
    URL, fetch, location:{origin}, caches:{open:async()=>cache},
    self:{addEventListener:(_, handler)=>{listener=handler;}}
  });
  return async (path='/assets/store.js', method='GET') => {
    let response;
    const pending=[];
    listener({
      request:new Request(new URL(path, origin), {method}),
      respondWith(promise){response=promise;},
      waitUntil(promise){pending.push(promise);}
    });
    const result=await response;
    await Promise.all(pending);
    return result?.text();
  };
}

test('a failed download or stale HTML gets exactly one fresh asset request', async()=>{
  for (const first of [()=>{throw Error('offline')},()=>new Response('<html>')]) {
    let calls=0;
    const visit=browser(async(_,options)=>{
      if (++calls===1) return first();
      assert.equal(options.cache,'reload');
      return js();
    });
    assert.equal(await visit(),'ready');
    assert.equal(calls,2);
  }
  let attempts=0;
  await assert.rejects(browser(async()=>{attempts++;throw Error('offline')})(),/offline/);
  assert.equal(attempts,2);
});

test('blocked reads and quota failures do not prevent rendering',async()=>{
  for (const cache of [
    {match:async()=>{throw Error('blocked')}},
    {match:async()=>new Response('<html>'),put:async()=>{throw Error('quota')}}
  ]) assert.equal(await browser(js,cache)(),'ready');
});

test('valid cache works offline and only same-origin static GETs are intercepted',async()=>{
  const visit=browser(()=>{throw Error('offline')},{match:js});
  assert.equal(await visit(),'ready');
  assert.equal(await visit('/api/v1/products'),undefined);
  assert.equal(await visit('/assets/app.js','POST'),undefined);
  assert.equal(await visit('https://external.example/assets/app.js'),undefined);
  assert.equal(await visit('/media/image'),undefined);
});
