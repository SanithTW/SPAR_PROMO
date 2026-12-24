import { Router } from 'express';
import { createOutlet, deleteOutlet, listOutlets, updateOutlet } from '../controllers/outletController.js';
import { authenticateUser } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/authorize.js';
import { RoleType } from '../types/index.js';

const router = Router();

router.use(authenticateUser);
// Everyone signed in can read the list (Promo Entry needs it); only Master Data and Admin change it.
router.get('/', listOutlets);
router.post('/', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), createOutlet);
router.patch('/:id', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), updateOutlet);
router.delete('/:id', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), deleteOutlet);

export default router;
