import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');

class Element {
  constructor(id = '') {
    this.id = id;
    this.value = '';
    this.textContent = '';
    this.disabled = false;
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.classes = new Set();
    this.classList = {
      toggle: (name, force) => {
        if (force) this.classes.add(name);
        else this.classes.delete(name);
      },
      add: (name) => this.classes.add(name),
    };
    this._html = '';
  }
  set innerHTML(value) {
    this._html = value;
    this.children = [];
    if (this.id === 'msel') {
      for (const match of value.matchAll(/<option value="(\d+)">/g)) {
        const option = new Element();
        option.value = match[1];
        this.children.push(option);
      }
      this.value = this.children.length ? this.children[0].value : '';
    } else if (value.includes('<td>')) {
      this.children = [...value.matchAll(/<td[^>]*>/g)].map(() => new Element());
    }
  }
  get innerHTML() {
    return this._html;
  }
  appendChild(child) {
    this.children.push(child);
    if (this.id === 'msel' && !this.value) this.value = child.value;
    return child;
  }
  content() {
    return [this.textContent, ...this.children.map((c) => c.content())].join('\n');
  }
}

async function page(failRead = false) {
  const elements = new Map();
  for (const match of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const el = new Element(match[1]);
    const value = match[0].match(/\bvalue="([^"]*)"/);
    if (value) el.value = value[1];
    elements.set(match[1], el);
  }
  elements.get('viewer').value = 'public';
  const client = {
    getBlockNumber: async () => {
      if (failRead) throw new Error('RPC unavailable');
      return 10n;
    },
    readContract: async ({ functionName }) => {
      if (functionName === 'milestoneCount') return 1n;
      if (functionName === 'statusOf') return 2;
      if (functionName === 'cancelled') return false;
      return '0x1111111111111111111111111111111111111111';
    },
  };
  const context = vm.createContext({
    console,
    BigInt,
    document: {
      getElementById: (id) => {
        assert.ok(elements.has(id), 'missing element ' + id);
        return elements.get(id);
      },
      createElement: () => new Element(),
      querySelectorAll: () => [],
    },
  });
  const module = new vm.SourceTextModule(readFileSync(new URL('./src/main.js', import.meta.url), 'utf8'), { context });
  await module.link((specifier) => {
    const exports =
      specifier === 'viem'
        ? {
            createPublicClient: () => client,
            http: () => null,
            parseAbi: (x) => x,
            isAddress: (x) => /^0x[0-9a-fA-F]{40}$/.test(x),
          }
        : { bscTestnet: { id: 97 } };
    return new vm.SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
      },
      { context },
    );
  });
  await module.evaluate();
  const get = (id) => elements.get(id);
  return {
    get,
    click: (id) => get(id).onclick(),
    view(name) {
      get('viewer').value = name;
      get('viewer').onchange();
    },
    log: () => get('log').content(),
  };
}

test('public and contractor logs follow each viewer decryption permissions', async () => {
  const p = await page();
  p.view('client');
  p.get('m-amt').value = '321';
  p.click('b-add');
  p.get('f-amt').value = '789';
  p.click('b-fund');
  p.click('b-submit');
  p.click('b-approve');

  assert.match(p.log(), /789 of 789 cUSD/);
  p.view('public');
  assert.doesNotMatch(p.log(), /321|789/);
  assert.match(p.log(), /MilestoneReleased/);
  assert.equal(p.get('m-amt').classes.has('hidden'), true);

  p.view('contractor');
  assert.match(p.log(), /received 321 cUSD/);
  assert.doesNotMatch(p.log(), /789/);
  p.view('client');
  assert.match(p.log(), /789 of 789 cUSD/);
  assert.equal(p.get('m-amt').classes.has('hidden'), false);
});

test('public approval logs are identical for full and capped payouts', async () => {
  const full = await page();
  full.click('b-add');
  full.click('b-fund');
  full.click('b-submit');
  full.click('b-approve');

  const short = await page();
  short.get('f-amt').value = '100';
  short.click('b-add');
  short.click('b-fund');
  short.click('b-submit');
  short.click('b-approve');
  assert.equal(full.log(), short.log());

  short.view('client');
  assert.match(short.log(), /released 100 cUSD; escrow was short/);
});

test('funding failure details are visible only to the client', async () => {
  const p = await page();
  p.get('f-amt').value = '9000';
  p.click('b-fund');
  assert.doesNotMatch(p.log(), /9000|too low/);
  p.view('client');
  assert.match(p.log(), /client balance too low/);
});

test('guided shortfall scenario releases two milestones and caps the second', async () => {
  const p = await page();
  p.click('b-shortfall');
  assert.equal(p.get('viewer').value, 'public');
  p.view('client');
  assert.equal(p.get('v-esc').textContent, '0 cUSD');
  assert.equal(p.get('v-rel').textContent, '600 cUSD');
  assert.match(p.log(), /approve\(1\): released 300 cUSD; escrow was short/);
});

test('guided refund scenario returns the remainder and rejects later actions', async () => {
  const p = await page();
  p.click('b-refund-scenario');
  p.view('client');
  assert.equal(p.get('v-state').textContent, 'Cancelled');
  assert.equal(p.get('v-rel').textContent, '300 cUSD');
  assert.equal(p.get('v-ref').textContent, '700 cUSD');
  p.get('msel').value = '1';
  p.click('b-submit');
  assert.match(p.log(), /revert IsCancelled/);
  p.click('b-reset');
  assert.equal(p.get('v-state').textContent, 'Active');
  assert.doesNotMatch(p.log(), /MilestoneReleased|IsCancelled/);
  p.click('b-shortfall');
  assert.equal(p.get('mtable').children.length, 2);
});

test('live panel clears stale data when a later read fails', async () => {
  const p = await page();
  p.get('live-addr').value = '0x1111111111111111111111111111111111111111';
  await p.click('b-read');
  assert.match(p.get('live-out').textContent, /Released/);
  p.get('live-addr').value = 'invalid';
  await p.click('b-read');
  assert.equal(p.get('live-out').textContent, '');
  assert.match(p.get('live-status').textContent, /Not deployed to BSC testnet yet/);

  const failing = await page(true);
  failing.get('live-addr').value = '0x1111111111111111111111111111111111111111';
  await failing.click('b-read');
  assert.match(failing.get('live-status').textContent, /RPC unavailable/);
});
