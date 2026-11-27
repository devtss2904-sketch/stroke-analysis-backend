const Joi = require('joi');

const singleLogSchema = Joi.object({
  event: Joi.string().trim().max(150).required().messages({
    'string.empty': 'Event is required',
    'any.required': 'Event is required',
  }),
  user_id: Joi.alternatives()
    .try(Joi.string().trim().allow(''), Joi.number())
    .allow(null)
    .optional(),
  error: Joi.alternatives()
    .try(Joi.object().unknown(true), Joi.array().items(Joi.any()))
    .required()
    .messages({
      'any.required': 'Error JSON is required',
      'alternatives.types': 'Error must be a valid JSON object or array',
    }),
  timestamp: Joi.date().optional(),
});

// Accepts a single { event, user_id, error } log, { logs: [...] }, or top-level array [...]
const createLogSchema = Joi.alternatives().try(
  singleLogSchema,
  Joi.object({
    logs: Joi.array().items(singleLogSchema).min(1).max(200).required().messages({
      'array.min': 'Logs array must contain at least one log entry',
      'array.max': 'Cannot upload more than 200 log entries in a single request',
    }),
  }),
  Joi.array().items(singleLogSchema).min(1).max(200).messages({
    'array.min': 'Logs array must contain at least one log entry',
    'array.max': 'Cannot upload more than 200 log entries in a single request',
  })
);

const queryLogSchema = Joi.object({
  event: Joi.string().trim().max(150).optional(),
  user_id: Joi.string().trim().max(100).optional(),
  search: Joi.string().trim().max(200).optional(),
  fromDate: Joi.date().iso().optional(),
  toDate: Joi.date().iso().optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(200).default(50),
});

module.exports = {
  createLogSchema,
  queryLogSchema,
};

