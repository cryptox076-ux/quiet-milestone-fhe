import { createPublicClient, http, parseAbi, isAddress } from 'viem';
import { bscTestnet } from 'viem/chains';

// ---------- Walkthrough simulation (mirrors QuietMilestone.sol rules) ----------
const STATUS = ['Open', 'Submitted', 'Released'];
let state;
let handleSeq = 0;

function handle() {
  handleSeq += 1;
  const hex = ((handleSeq * 2654435761) % 0xffffffff).toString(16).padStart(8, '0');
  return '0x' + hex + '…' + ((handleSeq * 40503) % 0xffff).toString(16).padStart(4, '0');
}

function reset() {
  state = {
    cancelled: false,
    escrowed: 0,
    released: 0,
    refunded: 0,
    clientTokens: 5000,
    contractorTokens: 0,
    strangerTokens: 5000,
    milestones: [],
    reached: 0,
  };
  log('Walkthrough reset. Client holds 5,000 cUSD (mock). Amounts are encrypted on chain.', 'priv');
  render();
}

const $ = (id) => document.getElementById(id);

function log(msg, cls = '') {
  const li = document.createElement('li');
  li.textContent = msg;
  if (cls) li.className = cls;
  $('log').prepend(li);
}

function fmt(value, allowed) {
  return allowed ? value.toLocaleString('en-US') + ' cUSD' : '🔒 ' + handle();
}

function render() {
  const viewer = $('viewer').value;
  const isClient = viewer === 'client';
  const isParty = viewer === 'client' || viewer === 'contractor';
  $('v-esc').textContent = fmt(state.escrowed, isClient);
  $('v-rel').textContent = fmt(state.released, isParty);
  $('v-ref').textContent = fmt(state.refunded, isClient);
  $('v-state').textContent = state.cancelled ? 'Cancelled' : 'Active';

  const tb = $('mtable');
  tb.innerHTML = '';
  state.milestones.forEach((m, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML =
      '<td>' +
      i +
      '</td><td class="' +
      (isParty ? '' : 'cipher') +
      '"></td><td><span class="pill s' +
      m.status +
      '">' +
      STATUS[m.status] +
      '</span></td>';
    tr.children[1].textContent = fmt(m.amount, isParty);
    tb.appendChild(tr);
  });
  if (!state.milestones.length) tb.innerHTML = '<tr><td colspan="3" class="hint">No milestones yet.</td></tr>';

  const sel = $('msel');
  const prev = sel.value;
  sel.innerHTML = state.milestones.map((_, i) => '<option value="' + i + '">Milestone #' + i + '</option>').join('');
  if (prev && Number(prev) < state.milestones.length) sel.value = prev;

  document.querySelectorAll('#steps li').forEach((li) => {
    li.classList.toggle(
      'done',
      Number(li.dataset.step) <= state.reached &&
        (Number(li.dataset.step) < state.reached || state.reached > 0 || state.milestones.length > 0),
    );
  });
  $('b-cancel').disabled = state.cancelled;
}

function selected() {
  return Number($('msel').value || 0);
}

$('b-add').onclick = () => {
  if (state.cancelled) return log('revert IsCancelled: project is cancelled (public state).', 'err');
  const amt = BigInt(Math.max(0, Math.floor(Number($('m-amt').value) || 0)));
  if (amt === 0n) return log('Enter a milestone amount above 0.', 'err');
  state.milestones.push({ amount: Number(amt), status: 0 });
  log(
    'addMilestone(enc ' + amt + '): milestone #' + (state.milestones.length - 1) + ' stored as ciphertext ' + handle(),
    'priv',
  );
  render();
};

function deposit(from, amt) {
  const balKey = from === 'client' ? 'clientTokens' : 'strangerTokens';
  const moved = state[balKey] >= amt ? amt : 0; // ERC-7984 moves nothing if the sender lacks funds
  state[balKey] -= moved;
  if (from !== 'client' || state.cancelled) {
    state[balKey] += moved;
    log(
      'confidentialTransferAndCall from ' +
        from +
        ': deposit returned to sender in the same tx (sender is not the client, or project cancelled).',
      'priv',
    );
    return;
  }
  state.escrowed += moved;
  state.reached = Math.max(state.reached, 1);
  log(
    'confidentialTransferAndCall(escrow, enc ' +
      amt +
      '): escrow credited the encrypted amount actually moved' +
      (moved === 0 ? ' (0, client balance too low; no revert)' : '') +
      '.',
    'priv',
  );
}

$('b-fund').onclick = () => {
  const amt = Math.max(0, Math.floor(Number($('f-amt').value) || 0));
  deposit('client', amt);
  render();
};
$('b-stranger').onclick = () => {
  deposit('stranger', 400);
  render();
};

$('b-submit').onclick = () => {
  const id = selected();
  const m = state.milestones[id];
  if (state.cancelled) return log('revert IsCancelled.', 'err');
  if (!m) return log('revert UnknownMilestone.', 'err');
  if (m.status !== 0) return log('revert BadStatus: milestone #' + id + ' is ' + STATUS[m.status] + '.', 'err');
  m.status = 1;
  state.reached = Math.max(state.reached, 2);
  log('submit(' + id + ') by contractor: milestone #' + id + ' is Submitted (public).');
  render();
};

$('b-approve').onclick = () => {
  const id = selected();
  const m = state.milestones[id];
  if (state.cancelled) return log('revert IsCancelled.', 'err');
  if (!m) return log('revert UnknownMilestone.', 'err');
  if (m.status !== 1) return log('revert BadStatus: milestone #' + id + ' must be Submitted first.', 'err');
  const payout = Math.min(m.amount, state.escrowed);
  state.escrowed -= payout;
  state.released += payout;
  state.contractorTokens += payout;
  m.status = 2;
  state.reached = Math.max(state.reached, 2);
  const capped = payout < m.amount;
  log(
    'approve(' +
      id +
      '): released encrypted payout = min(milestone, escrowed)' +
      (capped ? '. Escrow was short, payout silently capped; tx still succeeded.' : '.') +
      ' Public observers only see status Released.',
    'priv',
  );
  render();
};

$('b-cancel').onclick = () => {
  if (state.cancelled) return log('revert IsCancelled.', 'err');
  state.cancelled = true;
  const refund = state.escrowed;
  state.escrowed = 0;
  state.refunded += refund;
  state.clientTokens += refund;
  state.reached = 3;
  log(
    'cancel(): refunded the encrypted remaining escrow to the client. Released milestones stay with the contractor.',
    'priv',
  );
  render();
};

$('viewer').onchange = render;
$('b-reset').onclick = () => {
  $('log').innerHTML = '';
  reset();
};
reset();

// ---------- Tabs ----------
$('tab-sim').onclick = () => switchTab('sim');
$('tab-live').onclick = () => switchTab('live');
function switchTab(which) {
  $('sim').classList.toggle('hidden', which !== 'sim');
  $('live').classList.toggle('hidden', which !== 'live');
  $('tab-sim').classList.toggle('active', which === 'sim');
  $('tab-live').classList.toggle('active', which === 'live');
}

// ---------- Live BSC testnet reads ----------
const DEPLOYED = ''; // set to the deployed QuietMilestone address after BSC testnet deployment
$('live-addr').value = DEPLOYED;
const pub = createPublicClient({ chain: bscTestnet, transport: http('https://bsc-testnet-rpc.publicnode.com') });
const abi = parseAbi([
  'function client() view returns (address)',
  'function contractor() view returns (address)',
  'function token() view returns (address)',
  'function cancelled() view returns (bool)',
  'function milestoneCount() view returns (uint256)',
  'function statusOf(uint256) view returns (uint8)',
]);

$('b-connect').onclick = async () => {
  if (!window.ethereum) {
    $('live-status').textContent = 'No injected wallet found. Use the walkthrough mode instead.';
    return;
  }
  try {
    const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
    const chain = await window.ethereum.request({ method: 'eth_chainId' });
    $('live-status').textContent =
      'Connected ' +
      accounts[0] +
      (chain === '0x61' ? ' on BSC Testnet.' : ' (switch the wallet to BSC Testnet, chain id 97).');
  } catch (e) {
    $('live-status').textContent = 'Wallet connection failed: ' + (e.message || e);
  }
};

$('b-read').onclick = async () => {
  const addr = $('live-addr').value.trim();
  if (!isAddress(addr)) {
    $('live-status').textContent = DEPLOYED
      ? 'Enter a valid address.'
      : 'Not deployed to BSC testnet yet: the throwaway deployer has no tBNB (faucet needs a manual claim). Paste an address after deployment.';
    return;
  }
  try {
    const block = await pub.getBlockNumber();
    const [client, contractor, token, cancelled, count] = await Promise.all([
      pub.readContract({ address: addr, abi, functionName: 'client' }),
      pub.readContract({ address: addr, abi, functionName: 'contractor' }),
      pub.readContract({ address: addr, abi, functionName: 'token' }),
      pub.readContract({ address: addr, abi, functionName: 'cancelled' }),
      pub.readContract({ address: addr, abi, functionName: 'milestoneCount' }),
    ]);
    const statuses = [];
    for (let i = 0n; i < count; i++)
      statuses.push(STATUS[await pub.readContract({ address: addr, abi, functionName: 'statusOf', args: [i] })]);
    $('live-out').textContent = JSON.stringify(
      { block: Number(block), client, contractor, token, cancelled, milestoneCount: Number(count), statuses },
      null,
      2,
    );
    $('live-status').textContent =
      'Read public state at block ' + block + '. Encrypted balances are only decryptable by allowed parties.';
  } catch (e) {
    $('live-status').textContent = 'Read failed: ' + (e.shortMessage || e.message || e);
  }
};
