import '@fontsource-variable/nunito';
import { render } from 'preact';
import { App } from './app';
import './styles.css';

render(<App />, document.getElementById('app')!);

// The app loaded, so a later failed load may reload again (see public/recover.js).
try {
  sessionStorage.removeItem('chonk.reloaded');
} catch {
  /* private mode */
}
