const statsService = require('../services/stats.service');

const statsController = {
  async getSalary(req, res, next) {
    try {
      const result = await statsService.getSalaryStats(req.user, req.query || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async exportExcel(req, res, next) {
    try {
      const { workbook, filename } = await statsService.buildSalaryExcelWorkbook(
        req.user,
        req.query || {}
      );
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      await workbook.xlsx.write(res);
      res.end();
    } catch (err) {
      next(err);
    }
  },
};

module.exports = statsController;
