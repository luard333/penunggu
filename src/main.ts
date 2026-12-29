import './style.css';
import { GameApp } from './game/gameApp';

const app = new GameApp();
void app.init();

window.addEventListener('beforeunload', () => {
  app.dispose();
});
