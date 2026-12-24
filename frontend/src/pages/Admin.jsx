import React, { useState } from 'react';
import AdminUsers from './admin/AdminUsers';
import AdminRutas from './admin/AdminRutas';
import AdminBoletos from './admin/AdminBoletos';
import AdminStats from './admin/AdminStats';
import AdminLugares from './admin/AdminLugares';
import AdminFinanzas from './admin/AdminFinanzas';
import AdminVerificadores from './admin/AdminVerificadores';
import Icon from '../components/Icon';

const TABS = [
  { key: 'usuarios', label: 'Usuarios', icon: 'users', Comp: AdminUsers },
  { key: 'rutas', label: 'Rutas', icon: 'route', Comp: AdminRutas },
  { key: 'lugares', label: 'Lugares', icon: 'map', Comp: AdminLugares },
  { key: 'boletos', label: 'Boletos', icon: 'ticket', Comp: AdminBoletos },
  { key: 'verificadores', label: 'Verificadores', icon: 'qr', Comp: AdminVerificadores },
  { key: 'stats', label: 'Estadísticas', icon: 'chart', Comp: AdminStats },
  { key: 'finanzas', label: 'Finanzas', icon: 'banknote', Comp: AdminFinanzas },
];

export default function Admin() {
  const [active, setActive] = useState('usuarios');
  const Active = TABS.find(t => t.key === active)?.Comp || AdminUsers;

  return (
    <div className="dashboard-container admin-dashboard">
      <div className="container">
        <div className="dashboard-header">
          <h1>Panel de Administración</h1>
          <p>Gestión de usuarios, rutas, lugares turísticos, boletos y estadísticas</p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }}>
          {TABS.map(t => (
            <button
              key={t.key}
              onClick={() => setActive(t.key)}
              className={`btn ${active === t.key ? 'btn-primary' : 'btn-secondary'}`}
            >
              <Icon name={t.icon} size={16} /> {t.label}
            </button>
          ))}
        </div>

        <Active />
      </div>
    </div>
  );
}
