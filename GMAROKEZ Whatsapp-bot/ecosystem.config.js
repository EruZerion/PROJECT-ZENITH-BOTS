/**
 * ============================================================
 *  PM2 CONFIG  —  GMAROKEZ Bot
 *  Developer: Sir-Nalole
 *
 *  Jalankan:
 *    npm i -g pm2
 *    pm2 start ecosystem.config.js
 *    pm2 save          (simpan daftar process)
 *    pm2 startup       (auto-start saat server reboot)
 *    pm2 logs GMAROKEZ (lihat log)
 *    pm2 monit         (monitor RAM/CPU)
 *
 *  Command lain:
 *    pm2 restart GMAROKEZ
 *    pm2 stop GMAROKEZ
 *    pm2 delete GMAROKEZ
 * ============================================================
 */

module.exports = {
  apps: [
    {
      name: 'GMAROKEZ',
      script: 'index.js',
      cwd: __dirname,

      // interpreter
      exec_mode: 'fork',
      instances: 1, // WA session tidak bisa dipakai >1 instance
      watch: false,

      // auto restart
      autorestart: true,
      max_restarts: 50,
      restart_delay: 3000,
      min_uptime: 20000,
      max_uptime: null,

      // limitasi RAM -> restart kalau tembus 300M
      max_memory_restart: '300M',

      // logging
      time: true,
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      out_file: 'logs/gmarokez-out.log',
      error_file: 'logs/gmarokez-error.log',

      env: {
        NODE_ENV: 'production',
        PREFIX: '.',
      },
    },
  ],
};
