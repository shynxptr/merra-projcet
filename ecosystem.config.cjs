module.exports = {
  apps: [
    {
      name: "project-merra",
      script: "apps/bot/dist/index.js",
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "350M",
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
