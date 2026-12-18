import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const privateKey = generatePrivateKey();
const address = privateKeyToAccount(privateKey).address;
console.log(`# Paste into attacker/.env (gitignored). Fuji gas is not required for a receive-only address.`);
console.log(`ATTACKER_WALLET_PRIVATE_KEY=${privateKey}`);
console.log(`# address ${address}`);