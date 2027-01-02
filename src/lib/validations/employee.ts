import { z } from 'zod';

export const employeeSchema = z.object({
  full_name: z
    .string()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name too long'),
  mobile_number: z
    .string()
    .regex(/^[6-9]\d{9}$/, 'Enter valid 10-digit Indian mobile number')
    .or(z.literal('')),
  address: z.string().max(500, 'Address too long').optional().default(''),
  joining_date: z.string().optional().default(''),
  rate_per_attendance: z
    .number({ invalid_type_error: 'Rate must be a number' })
    .min(0, 'Rate cannot be negative')
    .max(100000, 'Rate too high'),
  status: z.enum(['active', 'inactive']).default('active'),
  category: z.enum(['tfo', 'operator', 'supervisor', 'master', 'helper'], {
    required_error: 'Please select a category',
  }),
  machines_handled: z
    .number({ invalid_type_error: 'Must be a number' })
    .min(0, 'Cannot be negative')
    .default(0),
  factory_id: z.string().uuid('Please select a valid factory').optional(),
});

export type EmployeeFormValues = z.infer<typeof employeeSchema>;
