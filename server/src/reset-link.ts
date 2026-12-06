import {createResetLink} from './auth';
const email=process.argv[2];
if(!email){console.error('Usage: npm run reset-link -- owner@example.com');process.exit(1);}
const link=createResetLink(email);
console.log(link?`Reset link (valid 1 hour):\n${link}`:'No account with that email.');
