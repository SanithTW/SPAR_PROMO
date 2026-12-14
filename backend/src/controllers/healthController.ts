import { Request, Response } from 'express';
import { fabricClient } from '../integrations/fabric/fabric.client.js';

export async function checkIntegrationsHealth(_req: Request, res: Response) {
  const fabricHealth = await fabricClient.checkHealth();

  return res.json({
    success: true,
    data: {
      productMaster: fabricHealth.status,
      sales: fabricHealth.status,
      fabric: fabricHealth.status,
    },
  });
}
