import { Router } from 'express';
import { createPromoType, deletePromoType, listPromoTypes, updatePromoType } from '../controllers/promoTypeController.js';
import { authenticateUser } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/authorize.js';
import { RoleType } from '../types/index.js';

const router = Router();

router.use(authenticateUser);
router.get('/', listPromoTypes);
router.post('/', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), createPromoType);
router.put('/:code', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), updatePromoType);
router.patch('/:code', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), updatePromoType);
router.delete('/:code', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), deletePromoType);

export default router;
