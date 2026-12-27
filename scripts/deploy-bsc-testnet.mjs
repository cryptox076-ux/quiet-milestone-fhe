// Deploys QuietMilestone to BNB Chain testnet (chain id 97), wired to the official cUSDCMock ERC-7984 token.
// Usage:
//   DEPLOYER_PRIVATE_KEY=0x... CONTRACTOR_ADDRESS=0x... node scripts/deploy-bsc-testnet.mjs
//   (or put the throwaway testnet-only key in ../testnet-keys/throwaway.json)
// Never use a mainnet private key here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, http, formatEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { bscTestnet } from 'viem/chains';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const CUSDC_MOCK = '0xbD875FBC6048461f703691793049Da082CeF9e78';
const rpc = process.env.BSC_TESTNET_RPC ?? 'https://bsc-testnet-rpc.publicnode.com';

let pk = process.env.DEPLOYER_PRIVATE_KEY;
if (!pk) {
  const f = path.join(root, '..', 'testnet-keys', 'throwaway.json');
  if (fs.existsSync(f)) pk = JSON.parse(fs.readFileSync(f, 'utf8')).privateKey;
}
if (!pk) {
  console.error('No deployer key. Set DEPLOYER_PRIVATE_KEY (testnet-only throwaway key).');
  process.exit(1);
}
const account = privateKeyToAccount(pk);
const contractor = process.env.CONTRACTOR_ADDRESS ?? '0x5f33aB098605A471B5978910ef1EbCF56d6552E0';
const token = process.env.TOKEN_ADDRESS ?? CUSDC_MOCK;

const pub = createPublicClient({ chain: bscTestnet, transport: http(rpc) });
const wallet = createWalletClient({ account, chain: bscTestnet, transport: http(rpc) });

const chainId = await pub.getChainId();
if (chainId !== 97) throw new Error('RPC is not BSC testnet, chainId=' + chainId);
const balance = await pub.getBalance({ address: account.address });
console.log('deployer', account.address, 'balance', formatEther(balance), 'tBNB');
if (balance === 0n) {
  console.error('Deployer has 0 tBNB. Fund it from https://www.bnbchain.org/en/testnet-faucet (captcha / manual claim).');
  process.exit(2);
}

const artifact = JSON.parse(
  fs.readFileSync(path.join(root, 'artifacts/contracts/QuietMilestone.sol/QuietMilestone.json'), 'utf8'),
);
const hash = await wallet.deployContract({ abi: artifact.abi, bytecode: artifact.bytecode, args: [token, contractor] });
console.log('deploy tx', hash);
const receipt = await pub.waitForTransactionReceipt({ hash });
if (receipt.status !== 'success') throw new Error('deployment failed');
const out = {
  network: 'bscTestnet',
  chainId: 97,
  quietMilestone: receipt.contractAddress,
  token,
  client: account.address,
  contractor,
  deployTx: hash,
  blockNumber: Number(receipt.blockNumber),
  deployedAt: new Date().toISOString(),
};
fs.writeFileSync(path.join(root, 'deployments/bscTestnet.json'), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out, null, 2));
console.log('explorer: https://testnet.bscscan.com/address/' + receipt.contractAddress);
