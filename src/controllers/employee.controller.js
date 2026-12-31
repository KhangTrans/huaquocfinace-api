const employeeService = require('../services/employee.service');

const employeeController = {
  async list(req, res, next) {
    try {
      const result = await employeeService.listEmployees();
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async getDetail(req, res, next) {
    try {
      const result = await employeeService.getEmployeeDetail(req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async create(req, res, next) {
    try {
      const result = await employeeService.createEmployee(req.body || {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },

  async update(req, res, next) {
    try {
      const result = await employeeService.updateEmployee(req.params.id, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
};

module.exports = employeeController;
