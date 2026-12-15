# LastCoinStanding

A community crypto elimination game built with React, Tailwind CSS, and Vite.

## Run locally

```sh
npm install
npm run dev
```

## Current state

The deployed site is a public **demo**. Votes and personal notes are stored in each visitor's browser. The `worker/` directory contains Cloudflare Worker, D1, and scheduled elimination scaffolding; it is not connected to the deployed site. It requires D1 provisioning, Turnstile keys, a Worker route, and launch verification before global voting can begin.

## Production build

```sh
npm run build
```
