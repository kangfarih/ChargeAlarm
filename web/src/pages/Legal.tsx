import { useEffect } from 'react';
import { Link } from 'react-router';

const useTitle = (title: string) => useEffect(() => { document.title = `${title} - Battery Alarm Effects Studio`; return () => { document.title = 'Battery Alarm Effects Studio'; }; }, [title]);

export function Terms() {
  useTitle('Terms');
  return (
    <main id="main" className="text">
      <h1>Terms for submitting effects</h1>
      <p>These apply when you submit an effect here, with a GitHub account or as a guest.</p>
      <ul>
        <li>It is your own work, or you have the right to share it.</li>
        <li>You let Battery Alarm show it on this site and offer it in its apps for free, and change it so that it runs well. It stays yours.</li>
        <li>It must not show hateful, sexual or violent content, copy a brand or character that is not yours, imitate system or security warnings to trick people, or be made to harm a phone.</li>
        <li>Avoid fast full-screen flashing, which can cause seizures.</li>
        <li>Every effect is reviewed before it is published. It can be turned down or taken down later, and an account that breaks these terms can be blocked.</li>
        <li>If someone publishes an effect and it is later taken down, people who installed it keep it.</li>
      </ul>
      <p>To report an effect, open it under <Link to="/">Discover</Link> and press Report. On a phone, it is under More.</p>
    </main>
  );
}

export function Privacy() {
  useTitle('Privacy');
  return (
    <main id="main" className="text">
      <h1>Privacy</h1>
      <p>You can discover effects without an account.</p>
      <h2>When you sign in with GitHub</h2>
      <p>This site learns your public GitHub number and username, and stores those two. It does not ask for your email address, your repositories or anything private.</p>
      <h2>When you continue as a guest</h2>
      <p>The site makes an account with a random number and a name like guest-a1b2c3, and keeps you in it with a cookie for 180 days. To limit how many guest accounts one connection can start, a scrambled form of your IP address is kept for one day, then deleted. If you sign in with GitHub later from the same browser, your guest effects move to your GitHub account.</p>
      <h2>What is stored</h2>
      <ul>
        <li>The effects you make, submit and publish, and reports you send.</li>
        <li>When you accepted the terms, and whether your account is blocked.</li>
        <li>One cookie that keeps you signed in: for 7 days with GitHub, 180 days as a guest. There are no advertising or tracking cookies.</li>
      </ul>
      <p>Your username is shown next to effects of yours that are published. The site runs on Vercel and its database on Neon; like any web host, they see the IP address of visitors.</p>
      <h2>Likes</h2>
      <p>Likes come from the Android app. For each one, the effect, the time and a scrambled ID of the phone are stored, so that one phone counts once. Tapping the heart again removes it.</p>
      <h2>Deleting your account</h2>
      <p>Open the account menu at the top of the page and press Delete my account. That removes your username, drafts, submissions and reports. Effects that were published stay, without your name. If the account was blocked, only its number is kept, so the block holds.</p>
      <p>The app has its own <a href="https://github.com/kangfarih/ChargeAlarm/blob/main/docs/privacy-policy.md">privacy policy</a>.</p>
    </main>
  );
}

export function NotFound() {
  useTitle('Not found');
  return (
    <main id="main" className="text">
      <h1>There is no page here</h1>
      <p className="soft">The address may be old or mistyped.</p>
      <Link className="button main" to="/">Discover effects</Link>
    </main>
  );
}
