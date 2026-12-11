import './styles.css';
import { App } from './app.js';
import { createWebPlatform } from './platform/web.js';

const canvas = document.getElementById('board');
const platform = createWebPlatform(canvas);
const app = new App(platform);
window.__pureChess = app;
app.start();
