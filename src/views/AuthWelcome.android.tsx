import { BarChart3, BookOpenCheck, Lightbulb } from 'lucide-react';
import { Chiluka } from '../components/mascot/Chiluka';
import { GoogleSignInButton } from '../components/auth/GoogleSignInButton';
import '../styles/play/auth.css';

interface AuthWelcomeAndroidProps {
  onGoogleSignIn: () => Promise<void>;
  onOpenLegal: () => void;
}

/** Sign-in screen of the installed app, shown before the student has signed in. */
export function AuthWelcomeAndroid({ onGoogleSignIn, onOpenLegal }: AuthWelcomeAndroidProps) {
  return (
    <main className="au-screen">
      <div className="au-screen-inner">
        <header className="au-brand">
          <img src="/pwa-192x192.png" alt="" width={34} height={34} />
          <span>Pariksha<b>GPT</b></span>
        </header>

        <section className="au-welcome" aria-labelledby="au-welcome-title">
          <div className="au-welcome-art" aria-hidden="true">
            <span className="au-bubble">Namaste! Ready to practise?</span>
            <Chiluka mood="wave" size={128} />
          </div>
          <h1 id="au-welcome-title">Practise real exam papers, a little every day</h1>
          <p>Previous-year questions from APPSC, TSPSC, UPSC, police exams and more, with an explanation for each answer.</p>

          <ul className="au-features">
            <li data-tone="teal"><span><BookOpenCheck size={19} /></span><b>Official papers</b></li>
            <li data-tone="violet"><span><Lightbulb size={19} /></span><b>Clear explanations</b></li>
            <li data-tone="sky"><span><BarChart3 size={19} /></span><b>See your progress</b></li>
          </ul>
        </section>

        <div className="au-screen-foot">
          <GoogleSignInButton onGoogleSignIn={onGoogleSignIn} />
          <p className="au-legal">
            By continuing you agree to our{' '}
            <button type="button" onClick={onOpenLegal}>Terms</button>
            {' '}and{' '}
            <button type="button" onClick={onOpenLegal}>Privacy Policy</button>.
          </p>
        </div>
      </div>
    </main>
  );
}
