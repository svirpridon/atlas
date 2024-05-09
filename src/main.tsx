import "react-widgets/styles.css";

import React from 'react';
import ReactDOM from 'react-dom/client';

import Hero from "./Hero.tsx";

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Hero />
  </React.StrictMode>
)
