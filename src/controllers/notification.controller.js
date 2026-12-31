const notificationService = require('../services/notification.service');

const notificationController = {
  async getRecent(req, res, next) {
    try {
      const result = await notificationService.getRecent(req.query.limit || 25);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async stream(req, res, next) {
    try {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const initPayload = await notificationService.getStreamInitPayload();
      res.write(`event: init\ndata: ${JSON.stringify(initPayload)}\n\n`);

      const onEvent = (evt) => {
        res.write(`event: attendance\ndata: ${JSON.stringify(evt)}\n\n`);
      };

      const unsubscribe = notificationService.subscribe(onEvent);

      const heartbeat = setInterval(() => {
        res.write(`: ping ${Date.now()}\n\n`);
      }, 25_000);

      req.on('close', () => {
        clearInterval(heartbeat);
        unsubscribe();
        res.end();
      });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = notificationController;
