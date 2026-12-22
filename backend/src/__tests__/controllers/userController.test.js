jest.mock('../../services/userService', () => ({
  create: jest.fn()
}));

const UserService = require('../../services/userService');
const UserController = require('../../controllers/userController');

function createResponse() {
  const res = {
    status: jest.fn(),
    json: jest.fn()
  };
  res.status.mockReturnValue(res);
  return res;
}

describe('UserController.create duplicate-key responses', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('reports a stale cedula index instead of falsely claiming a passport exists', async () => {
    UserService.create.mockRejectedValue({
      code: 11000,
      keyPattern: { cedula: 1 },
      keyValue: { cedula: null }
    });
    const req = { body: { pasaporte: 'AB123456' } };
    const res = createResponse();

    await UserController.create(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.stringContaining('índice de cédula y está bloqueando pasaportes nuevos')
    });
  });

  test('reports the exact duplicated identity field', async () => {
    UserService.create.mockRejectedValue({
      code: 11000,
      keyPattern: { pasaporte: 1 }
    });
    const req = { body: { pasaporte: 'AB123456' } };
    const res = createResponse();

    await UserController.create(req, res);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Ya existe una cuenta con ese pasaporte.'
    });
  });
});
