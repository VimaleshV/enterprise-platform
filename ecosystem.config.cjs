// PM2 process file for the server. Started/reloaded by scripts/deploy.sh:
//   pm2 startOrReload ecosystem.config.cjs --update-env
// Backend reads backend/.env (dotenv); Nginx in front sends /api -> 4000, the rest -> 3000.
module.exports = {
  apps: [
    {
      name: 'enterprise-backend',
      cwd: './backend',
      script: 'dist/server.js',
      instances: 2,            // cluster mode: stateless API, zero-downtime reloads
      exec_mode: 'cluster',
      kill_timeout: 10000,     // matches the app's graceful shutdown on SIGINT/SIGTERM
      env: { NODE_ENV: 'production' },
    },
    {
      name: 'enterprise-frontend',
      cwd: './frontend',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000',
      env: { NODE_ENV: 'production' },
    },
  ],
};
