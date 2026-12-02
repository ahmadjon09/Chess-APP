import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';

test('board finish effect handles both winners, draw, resignation and hidden/unfinished state', async () => {
  const vite = await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true},appType:'custom'});
  try {
    const {BoardResultAnimation} = await vite.ssrLoadModule('/src/components/common/BoardResultAnimation.tsx');
    const render=(props)=>renderToStaticMarkup(React.createElement(BoardResultAnimation,{whiteName:'Alice',blackName:'Bob',lang:'en',...props}));
    assert.match(render({result:'1-0'}), /Alice · wins/);
    assert.match(render({result:'0-1'}), /Bob · wins/);
    assert.match(render({result:'1/2-1/2'}), /Draw/);
    assert.match(render({result:'½–½'}), /board-result-draw/);
    assert.match(render({result:'0-1',termination:'resignation'}), /Alice resigned/);
    assert.match(render({result:'1-0'}), /pointer-events-none/);
    assert.equal(render({result:'*'}),'');assert.equal(render({result:'1-0',hidden:true}),'');
    const css=readFileSync('src/index.css','utf8');
    assert.match(css, /prefers-reduced-motion: reduce/);
    assert.match(css, /\.board-result-spark \{ display: none; animation: none; \}/);
  } finally {await vite.close();}
});
