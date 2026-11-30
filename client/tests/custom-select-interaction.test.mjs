import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

test('custom select search, keyboard choice, empty results and reopening work', async () => {
  const dom = new JSDOM('<!doctype html><html lang="en"><body></body></html>', { url: 'https://localhost/' });
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'MutationObserver', 'CustomEvent', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle']) Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true, writable: true });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.PointerEvent = window.MouseEvent;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.HTMLElement.prototype.hasPointerCapture = () => false;
  window.HTMLElement.prototype.releasePointerCapture = () => {};
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  const React = (await import('react')).default;
  const { render, fireEvent, waitFor, cleanup, act } = await import('@testing-library/react');
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { CustomSelect } = await vite.ssrLoadModule('/src/components/common/CustomSelect.tsx');
    function Demo() { const [value, setValue] = React.useState('UZ'); return React.createElement(CustomSelect, { label: 'Country', value, onChange: setValue, options: [{ value: 'UZ', label: 'Uzbekistan' }, { value: 'US', label: 'United States' }, { value: 'FR', label: 'France' }] }); }
    const view = render(React.createElement(Demo));
    fireEvent.click(view.getByRole('combobox', { name: 'Country' }));
    const search = await waitFor(() => view.getByRole('combobox', { name: 'Search: Country' }));
    fireEvent.change(search, { target: { value: 'fr' } });
    assert.equal(view.getAllByRole('option').length, 1); assert.equal(view.getByRole('option').textContent, 'France');
    fireEvent.keyDown(search, { key: 'Enter' });
    await waitFor(() => assert.match(view.getByRole('combobox', { name: 'Country' }).textContent, /France/));
    fireEvent.click(view.getByRole('combobox', { name: 'Country' }));
    const again = await waitFor(() => view.getByRole('combobox', { name: 'Search: Country' }));
    assert.equal(again.value, ''); fireEvent.change(again, { target: { value: 'notfound' } });
    assert.equal(view.queryAllByRole('option').length, 0); assert.ok(view.getByText('No matches'));
    fireEvent.keyDown(again, { key: 'Escape' });
    await waitFor(() => assert.equal(view.queryByRole('listbox'), null));
    assert.match(view.getByRole('combobox', { name: 'Country' }).textContent, /France/);
    view.unmount();
    function RequiredDemo() { const [value, setValue] = React.useState(''); return React.createElement('form', null, React.createElement(CustomSelect, { label: 'Country', required: true, value, onChange: setValue, options: [{ value: 'UZ', label: 'Uzbekistan' }] })); }
    const required = render(React.createElement(RequiredDemo));
    const form = required.container.querySelector('form');
    let valid; act(() => { valid = form.checkValidity(); }); assert.equal(valid, false);
    const requiredSearch = await waitFor(() => required.getByRole('combobox', { name: 'Search: Country' }));
    fireEvent.keyDown(requiredSearch, { key: 'Enter' });
    await waitFor(() => assert.equal(form.checkValidity(), true));
  } finally { cleanup(); await vite.close(); dom.window.close(); }
});
