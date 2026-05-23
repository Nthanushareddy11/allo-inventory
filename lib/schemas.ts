import { z } from "zod";

export const CreateReservationSchema = z.object({
  productId: z.string().min(1),
  warehouseId: z.string().min(1),
  units: z.number().int().min(1).max(100),
});

export type CreateReservationInput = z.infer<typeof CreateReservationSchema>;
