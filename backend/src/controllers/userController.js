const UserService = require('../services/userService');

/**
 * PATRÓN DE DISEÑO: Service Layer Pattern (Controlador)
 * Maneja HTTP y delega la lógica a UserService.
 */

exports.getAll = async (req, res) => {
  try {
    const { page, limit, search, estado, role } = req.query;
    // Retrocompatible: sin page/limit devuelve un array; con ellos, { data, pagination }.
    // `estado` es opcional: sin él se listan todas las cuentas (activas, bloqueadas y de baja).
    const result = await UserService.getAll({ page, limit, search, estado, role });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getCount = async (req, res) => {
  try {
    const estados = await UserService.contarPorEstado();
    res.json({
      total: Object.values(estados).reduce((total, cantidad) => total + cantidad, 0),
      estados
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.create = async (req, res) => {
  try {
    const user = await UserService.create(req.body);
    res.status(201).json(user);
  } catch (err) {
    if (err?.code === 11000) {
      const field = Object.keys(err.keyPattern || {})[0]
        || err.message?.match(/index:\s+([A-Za-z0-9_]+)_1/)?.[1]?.replace(/_1$/, '');

      if (field === 'cedula' && !req.body?.cedula) {
        return res.status(500).json({
          error: 'La base de datos tiene desactualizado el índice de cédula y está bloqueando pasaportes nuevos. Ejecuta `npm run migrate:user-cedula-index -- --apply` para corregirlo.'
        });
      }

      const messages = {
        cedula: 'Ya existe una cuenta con esa cédula.',
        pasaporte: 'Ya existe una cuenta con ese pasaporte.',
        email: 'Ya existe una cuenta con ese correo electrónico.'
      };
      return res.status(409).json({
        error: messages[field] || 'Ya existe una cuenta con uno de los datos únicos proporcionados.'
      });
    }
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    if (err.message?.toLowerCase().includes('cédula') || err.message?.toLowerCase().includes('cedula') ||
        err.message?.toLowerCase().includes('pasaporte') || err.message?.toLowerCase().includes('teléfono')) {
      return res.status(400).json({ error: err.message });
    }
    res.status(400).json({ error: err.message || 'Error al crear el usuario' });
  }
};

exports.getOne = async (req, res) => {
  try {
    const user = await UserService.getById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Actualización administrativa: permite cambiar el rol.
exports.update = async (req, res) => {
  try {
    const updated = await UserService.update(req.params.id, req.body, { allowRole: true });
    if (!updated) return res.status(404).json({ error: 'User not found' });
    res.json(updated);
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'Dato duplicado' });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: err.message });
    }
    if (err.name === 'CastError') {
      return res.status(400).json({ error: 'ID inválido' });
    }
    res.status(500).json({ error: 'Error al actualizar el usuario' });
  }
};

// Auto-edición de perfil (/me): NUNCA permite cambiar el rol.
exports.updateMe = async (req, res) => {
  try {
    const updated = await UserService.update(req.user.id.toString(), req.body, { allowRole: false });
    if (!updated) return res.status(404).json({ error: 'User not found' });
    res.json(updated);
  } catch (err) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    if (err.name === 'CastError') {
      return res.status(400).json({ error: 'ID inválido' });
    }
    res.status(500).json({ error: 'Error al actualizar el perfil' });
  }
};

exports.verifyPassword = async (req, res) => {
  const valid = await UserService.verifyPassword(req.user.id.toString(), req.body.password);
  if (!valid) return res.status(400).json({ error: 'La contraseña actual es incorrecta' });
  res.json({ valid: true });
};

/**
 * DELETE /api/users/:id — eliminación administrativa condicionada.
 *
 * Una cuenta sin actividad relacionada se elimina físicamente. Si conserva
 * reservas o historial, se bloquea y el documento se mantiene para proteger
 * las referencias históricas.
 */
exports.remove = async (req, res) => {
  try {
    const result = await UserService.removeFromAdmin(req.params.id, {
      actorId: req.user?._id || null
    });

    if (!result) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (!result.deleted) {
      return res.json({
        message: 'La cuenta fue bloqueada porque conserva reservas o historial en la plataforma',
        deleted: false,
        blocked: true,
        data: result.data
      });
    }

    res.json({
      message: 'Usuario eliminado correctamente',
      deleted: true,
      blocked: false
    });
  } catch (err) {
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
};

/**
 * DELETE /api/users/me — el usuario da de baja su propia cuenta.
 *
 * #17BUG (documentado y corregido con esta ruta) — Antes el frontend
 * (`services/users.js` → `deleteCurrentUser`) resolvía la baja propia pidiendo
 * `/users/me` para sacar el `_id` y llamando después a `DELETE /api/users/:id`.
 * Pero esa ruta está protegida con `requireAdminAccess`, así que para un usuario
 * con rol USER devolvía siempre 403 "Acceso administrativo requerido": el botón
 * "Eliminar Cuenta" del perfil NUNCA funcionó para un usuario normal (solo un
 * administrador podía darse de baja a sí mismo). Además gastaba dos peticiones
 * para algo que el token ya identifica.
 */
exports.removeMe = async (req, res) => {
  try {
    const result = await UserService.softDelete(req.user._id.toString(), {
      motivo: 'Baja solicitada por el titular desde su perfil',
      actorId: req.user._id
    });

    if (!result) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      message: 'Tu cuenta ha sido dada de baja. Tu historial de reservas se conserva.',
      estado: result.estado
    });
  } catch (err) {
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
};

/**
 * PATCH /api/users/:id/estado — bloquear, reactivar o dar de baja una cuenta (Admin).
 * Sustituye al borrado físico como herramienta de moderación.
 */
/**
 * PATCH/POST /api/users/:id/restore — reactivar una cuenta (Admin).
 *
 * Viene de la rama remota, que modelaba las bajas con `isDeleted`. Al unificar
 * en el campo `estado` (ACTIVO / BLOQUEADO / ELIMINADO), «restaurar» es
 * exactamente volver a ACTIVO, así que esto es un alias de `cambiarEstado` y no
 * una segunda forma de hacer lo mismo. Se conserva el nombre y la forma de la
 * respuesta para no romper su ruta, su test ni el frontend que ya los usa.
 */
exports.restore = async (req, res) => {
  try {
    const updated = await UserService.cambiarEstado(req.params.id, 'ACTIVO', {
      actorId: req.user?._id || null
    });

    if (!updated) {
      return res.status(404).json({ error: 'La cuenta no existe' });
    }

    res.json({
      message: 'Cuenta restaurada exitosamente. Sus datos e historial fueron conservados.',
      restored: true,
      user: updated
    });
  } catch (err) {
    if (err.name === 'CastError') {
      return res.status(400).json({ error: 'ID inválido' });
    }
    // 409 = ya estaba activa. Para «restaurar» eso no es un fallo.
    if (err.statusCode === 409) {
      return res.status(409).json({ error: 'La cuenta ya está activa' });
    }
    res.status(err.statusCode || 400).json({ error: err.message || 'No se pudo restaurar la cuenta' });
  }
};

exports.cambiarEstado = async (req, res) => {
  try {
    const { estado, motivo } = req.body;

    const updated = await UserService.cambiarEstado(req.params.id, estado, {
      motivo: motivo || null,
      actorId: req.user?._id || null
    });

    if (!updated) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      message: `Cuenta actualizada a estado ${updated.estado}`,
      data: updated
    });
  } catch (err) {
    if (err.name === 'CastError') {
      return res.status(400).json({ error: 'ID inválido' });
    }
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
};
