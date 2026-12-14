import { Router } from 'express';
import * as productController from '../controllers/productController.js';
import { authenticateUser } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/authorize.js';
import { RoleType } from '../types/index.js';

const router = Router();

router.use(authenticateUser);

router.get('/summary', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), productController.getMasterDataSummary);
router.get('/master', productController.listMasterProducts);
router.get('/master/departments', productController.listMasterDepartments);
router.get('/search', productController.searchProducts);
router.get('/', productController.listProducts);
router.get('/:id', productController.getProduct);

// Master Data & Admin Catalog Management
router.post('/import', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), productController.importProducts);
router.post('/sync', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), productController.syncProducts);
router.post('/', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), productController.createProduct);
router.put('/:id', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), productController.updateProduct);
router.patch('/:id', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), productController.updateProduct);
router.patch('/:id/status', requireRole([RoleType.MASTER_DATA, RoleType.ADMIN]), productController.updateProductStatus);

export default router;
