import { useMemo, useState } from 'react';
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { canAccessPath, getRoleMeta, ROLE_LIST } from '../config/rbac';
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Receipt,
  Users,
  BarChart3,
  ShieldCheck,
  Settings,
  Menu,
  X,
  Store,
  Calendar,
  Truck,
  ChevronDown,
  ChevronRight,
  Wrench,
  Layers,
  FolderTree,
  Ruler,
  ArrowLeftRight,
  SlidersHorizontal,
  Warehouse,
  Building2,
  FileText,
  ClipboardList,
  FileCheck2,
  RotateCcw,
  PackageCheck,
  Repeat,
  ArrowDownToLine,
  ArrowUpFromLine,
  Hash,
  Wallet,
  CreditCard,
  Banknote,
  LogOut,
  User,
  Sun,
  Moon,
} from 'lucide-react';
import { cn } from '../utils/cn';
import { formatDate } from '../utils/formatDate';

const topNavItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, iconColor: 'text-sky-400' },
];

const salesMenuItems = [
  {
    key: 'penjualan-setup',
    label: 'Setup',
    icon: Wrench,
    iconColor: 'text-amber-400',
    children: [
      { to: '/customers', label: 'Master Pelanggan', icon: Users, iconColor: 'text-pink-400' },
    ],
  },
  {
    key: 'penjualan-transaksi',
    label: 'Transaksi',
    icon: FileText,
    iconColor: 'text-sky-400',
    children: [
      { to: '/pos', label: 'Kasir (POS)', icon: ShoppingCart, iconColor: 'text-emerald-400' },
      {
        to: '/member-orders',
        label: 'Penjualan Online',
        icon: ClipboardList,
        iconColor: 'text-amber-400',
      },
    ],
  },
  {
    key: 'penjualan-laporan',
    label: 'Laporan',
    icon: BarChart3,
    iconColor: 'text-sky-400',
    children: [
      {
        to: '/transactions',
        label: 'Riwayat Penjualan',
        icon: ShoppingCart,
        iconColor: 'text-teal-400',
      },
      { to: '/reports', label: 'Grafik Penjualan', icon: BarChart3, iconColor: 'text-emerald-400' },
      {
        to: '/reports/master/customers',
        label: 'Daftar Pelanggan',
        icon: Users,
        iconColor: 'text-pink-400',
      },
    ],
  },
];

const reportMenuItems = [];

const warehouseMenuItems = [
  {
    key: 'gudang-setup',
    label: 'Setup',
    icon: Wrench,
    iconColor: 'text-amber-400',
    children: [
      {
        to: '/procurement/setup/warehouses',
        label: 'Master Gudang',
        icon: Warehouse,
        iconColor: 'text-lime-400',
      },
    ],
  },
  {
    key: 'gudang-transaksi',
    label: 'Transaksi',
    icon: FileText,
    iconColor: 'text-sky-400',
    children: [
      {
        to: '/procurement/warehouse/goods-receipt',
        label: 'Penerimaan Barang',
        icon: PackageCheck,
        iconColor: 'text-emerald-400',
      },
      {
        key: 'mutasi',
        label: 'Mutasi',
        icon: Repeat,
        iconColor: 'text-cyan-400',
        children: [
          {
            to: '/procurement/warehouse/mutation-in',
            label: 'Mutasi Masuk',
            icon: ArrowDownToLine,
            iconColor: 'text-teal-400',
          },
          {
            to: '/procurement/warehouse/mutation-out',
            label: 'Mutasi Keluar',
            icon: ArrowUpFromLine,
            iconColor: 'text-orange-400',
          },
        ],
      },
    ],
  },
  {
    key: 'gudang-proses',
    label: 'Proses',
    icon: Settings,
    iconColor: 'text-emerald-400',
    children: [
      {
        to: '/procurement/warehouse/stock-opname',
        label: 'Stok Opname',
        icon: PackageCheck,
        iconColor: 'text-indigo-400',
      },
      {
        to: '/procurement/warehouse/stock-adjustment',
        label: 'Stok Adjustment',
        icon: Wrench,
        iconColor: 'text-emerald-400',
      },
    ],
  },
  {
    key: 'gudang-laporan',
    label: 'Laporan',
    icon: BarChart3,
    iconColor: 'text-sky-400',
    children: [
      {
        to: '/reports/physical-inventory',
        label: 'Persediaan Fisik & Harga',
        icon: Package,
        iconColor: 'text-cyan-400',
      },
      {
        to: '/procurement/warehouse/stocks',
        label: 'Monitoring Stok & Batch',
        icon: Package,
        iconColor: 'text-sky-400',
      },
    ],
  },
  {
    to: '/procurement/warehouse/closing',
    label: 'Tutup Buku Gudang',
    icon: ShieldCheck,
    iconColor: 'text-amber-400',
  },
];

const financeMenuItems = [
  {
    key: 'keuangan-setup',
    label: 'Setup',
    icon: Wrench,
    iconColor: 'text-amber-400',
    alwaysShowGroup: true,
    children: [],
  },
  {
    key: 'keuangan-transaksi',
    label: 'Transaksi',
    icon: FileText,
    iconColor: 'text-sky-400',
    children: [
      { to: '/finance/petty-cash', label: 'Petty Cash', icon: Wallet, iconColor: 'text-amber-400' },
      {
        to: '/finance/ap-bills',
        label: 'Tagihan (AP)',
        icon: CreditCard,
        iconColor: 'text-rose-400',
      },
      {
        to: '/finance/ap-cashier',
        label: 'Kasir Pembayaran (AP)',
        icon: Banknote,
        iconColor: 'text-emerald-400',
      },
    ],
  },
  {
    key: 'keuangan-proses',
    label: 'Proses',
    icon: Settings,
    iconColor: 'text-emerald-400',
    children: [
      {
        to: '/finance/daily-closing',
        label: 'Tutup Kasir Harian',
        icon: ShieldCheck,
        iconColor: 'text-emerald-400',
      },
    ],
  },
  {
    key: 'keuangan-laporan',
    label: 'Laporan',
    icon: BarChart3,
    iconColor: 'text-sky-400',
    alwaysShowGroup: true,
    children: [],
  },
];

const sdmMenuItems = [
  {
    key: 'sdm-setup',
    label: 'Setup',
    icon: Wrench,
    iconColor: 'text-amber-400',
    children: [
      { to: '/sdm/setup/genders', label: 'Jenis Kelamin', icon: Users, iconColor: 'text-sky-400' },
      {
        to: '/sdm/setup/marital-statuses',
        label: 'Status Perkawinan',
        icon: Users,
        iconColor: 'text-pink-400',
      },
      {
        to: '/sdm/setup/educations',
        label: 'Pendidikan Terakhir',
        icon: FileText,
        iconColor: 'text-amber-400',
      },
      { to: '/sdm/setup/positions', label: 'Jabatan', icon: ShieldCheck, iconColor: 'text-emerald-400' },
      {
        to: '/sdm/setup/employment-types',
        label: 'Tipe Karyawan',
        icon: Layers,
        iconColor: 'text-cyan-400',
      },
    ],
  },
  {
    key: 'sdm-transaksi',
    label: 'Transaksi',
    icon: FileText,
    iconColor: 'text-sky-400',
    children: [
      { to: '/sdm/employees', label: 'Data Karyawan', icon: Users, iconColor: 'text-pink-400' },
    ],
  },
  {
    key: 'sdm-laporan',
    label: 'Laporan',
    icon: BarChart3,
    iconColor: 'text-sky-400',
    alwaysShowGroup: true,
    children: [],
  },
];

const adminMenuItems = [
  {
    to: '/admin/organizations',
    label: 'Setup Organisasi',
    icon: Building2,
    iconColor: 'text-cyan-400',
  },
  { to: '/settings', label: 'Pengaturan Toko', icon: Store, iconColor: 'text-sky-400' },
  {
    to: '/admin/number-formats',
    label: 'Format Nomor Transaksi',
    icon: Hash,
    iconColor: 'text-amber-400',
  },
  { to: '/users', label: 'Manajemen Pengguna', icon: ShieldCheck, iconColor: 'text-emerald-400' },
  {
    to: '/admin/role-permissions',
    label: 'Otorisasi Hak Akses Role',
    icon: ShieldCheck,
    iconColor: 'text-amber-400',
  },
  {
    to: '/admin/user-org-access',
    label: 'Detail Akses Cabang',
    icon: Building2,
    iconColor: 'text-indigo-400',
  },
  {
    to: '/admin/reset-database',
    label: 'Reset Database',
    icon: RotateCcw,
    iconColor: 'text-rose-400',
  },
];

const procurementTree = [
  {
    key: 'setup',
    label: 'Setup',
    icon: Wrench,
    iconColor: 'text-amber-400',
    children: [
      {
        to: '/procurement/setup/item-groups',
        label: 'Kelompok Barang',
        icon: Layers,
        iconColor: 'text-amber-400',
      },
      {
        to: '/procurement/setup/item-subgroups',
        label: 'Sub Kelompok Barang',
        icon: FolderTree,
        iconColor: 'text-orange-400',
      },
      {
        to: '/procurement/setup/master-items',
        label: 'Master Barang',
        icon: Package,
        iconColor: 'text-sky-400',
      },
      {
        to: '/procurement/setup/product-prices',
        label: 'Harga Produk (Periode)',
        icon: Banknote,
        iconColor: 'text-emerald-400',
      },
      {
        to: '/procurement/setup/units',
        label: 'Satuan Barang',
        icon: Ruler,
        iconColor: 'text-cyan-400',
      },
      {
        to: '/procurement/setup/unit-conversions',
        label: 'Konversi Satuan',
        icon: ArrowLeftRight,
        iconColor: 'text-teal-400',
      },
      {
        to: '/procurement/setup/min-max-stock',
        label: 'Minimum Maximum Stok',
        icon: SlidersHorizontal,
        iconColor: 'text-yellow-400',
      },
      {
        to: '/procurement/setup/suppliers',
        label: 'Supplier',
        icon: Building2,
        iconColor: 'text-violet-400',
      },
    ],
  },
  {
    key: 'transaksi',
    label: 'Transaksi',
    icon: FileText,
    iconColor: 'text-sky-400',
    children: [
      {
        to: '/procurement/transactions/purchase-request',
        label: 'Purchase Request',
        icon: ClipboardList,
        iconColor: 'text-amber-400',
      },
      {
        to: '/procurement/transactions/purchase-order',
        label: 'Purchase Order',
        icon: FileCheck2,
        iconColor: 'text-emerald-400',
      },
      {
        to: '/procurement/transactions/return-po',
        label: 'Return PO',
        icon: RotateCcw,
        iconColor: 'text-rose-400',
      },
    ],
  },
  {
    key: 'pengadaan-laporan',
    label: 'Laporan',
    icon: BarChart3,
    iconColor: 'text-sky-400',
    children: [
      {
        to: '/reports/purchase-history',
        label: 'Riwayat Pembelian',
        icon: FileCheck2,
        iconColor: 'text-violet-400',
      },
      {
        to: '/reports/purchase-chart',
        label: 'Grafik Pembelian',
        icon: BarChart3,
        iconColor: 'text-sky-400',
      },
      {
        to: '/reports/master/products',
        label: 'Daftar Produk',
        icon: Package,
        iconColor: 'text-amber-400',
      },
      {
        to: '/reports/master/suppliers',
        label: 'Daftar Supplier',
        icon: Building2,
        iconColor: 'text-rose-400',
      },
    ],
  },
];

function getInitialOpenGroup(pathname) {
  if (pathname === '/customers') return 'penjualan-setup';
  if (pathname === '/pos' || pathname === '/member-orders') return 'penjualan-transaksi';
  if (pathname.startsWith('/procurement/setup') && pathname !== '/procurement/setup/warehouses') {
    return 'setup';
  }
  if (pathname.startsWith('/procurement/transactions')) return 'transaksi';
  return null;
}

function filterMenuByRole(items, role) {
  return items
    .map((item) => {
      if (item.children) {
        const filteredChildren = filterMenuByRole(item.children, role);
        if (filteredChildren.length === 0 && !item.alwaysShowGroup) return null;
        return { ...item, children: filteredChildren };
      }
      return canAccessPath(role, item.to) ? item : null;
    })
    .filter(Boolean);
}

export default function DashboardLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    currentUser,
    rolePermissions,
    organizations,
    allowedOrgIds,
    switchRole,
    switchOrganization,
    logout,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const activeRole = currentUser?.role || 'Kasir';
  const roleMeta = getRoleMeta(activeRole);
  const hasPageAccess = canAccessPath(activeRole, location.pathname);

  const visibleTopNav = useMemo(
    () => filterMenuByRole(topNavItems, activeRole),
    [activeRole, rolePermissions]
  );
  const visibleSales = useMemo(
    () => filterMenuByRole(salesMenuItems, activeRole),
    [activeRole, rolePermissions]
  );
  const visibleProcurement = useMemo(
    () => filterMenuByRole(procurementTree, activeRole),
    [activeRole, rolePermissions]
  );
  const visibleWarehouse = useMemo(
    () => filterMenuByRole(warehouseMenuItems, activeRole),
    [activeRole, rolePermissions]
  );
  const visibleFinance = useMemo(
    () => filterMenuByRole(financeMenuItems, activeRole),
    [activeRole, rolePermissions]
  );
  const visibleSdm = useMemo(
    () => filterMenuByRole(sdmMenuItems, activeRole),
    [activeRole, rolePermissions]
  );
  const visibleReports = useMemo(
    () => filterMenuByRole(reportMenuItems, activeRole),
    [activeRole, rolePermissions]
  );
  const visibleAdmin = useMemo(
    () => filterMenuByRole(adminMenuItems, activeRole),
    [activeRole, rolePermissions]
  );
  const isSalesPath =
    location.pathname === '/pos' ||
    location.pathname === '/member-orders' ||
    location.pathname === '/customers';
  const isWarehousePath =
    location.pathname.startsWith('/procurement/warehouse') ||
    location.pathname === '/procurement/setup/warehouses' ||
    location.pathname === '/reports/physical-inventory';
  const isProcurementPath = location.pathname.startsWith('/procurement') && !isWarehousePath;
  const isFinancePath = location.pathname.startsWith('/finance');
  const isSdmPath = location.pathname.startsWith('/sdm');
  const isReportPath =
    (location.pathname === '/reports' ||
      location.pathname === '/transactions' ||
      location.pathname.startsWith('/reports/')) &&
    location.pathname !== '/reports/physical-inventory';
  const isAdminPath =
    location.pathname === '/settings' ||
    location.pathname === '/users' ||
    location.pathname.startsWith('/admin');

  const [mobileOpen, setMobileOpen] = useState(false);
  const [isUserInfoOpen, setIsUserInfoOpen] = useState(false);
  const [pendingOrgSwitch, setPendingOrgSwitch] = useState(null);
  const [switchingOrg, setSwitchingOrg] = useState(false);
  const [openSection, setOpenSection] = useState(() => {
    if (isSalesPath) return 'penjualan';
    if (isWarehousePath) return 'gudang';
    if (isProcurementPath) return 'pengadaan';
    if (isFinancePath) return 'keuangan';
    if (isSdmPath) return 'sdm';
    if (isReportPath) return 'laporan';
    if (isAdminPath) return 'administrator';
    return null;
  });
  const [openGroup, setOpenGroup] = useState(() => getInitialOpenGroup(location.pathname));
  const [openSubGroup, setOpenSubGroup] = useState(() => {
    if (location.pathname === '/procurement/setup/warehouses') return 'gudang-setup';
    if (location.pathname.includes('/mutation-')) return 'mutasi';
    if (
      location.pathname === '/reports' ||
      location.pathname === '/reports/purchase-chart' ||
      location.pathname === '/transactions' ||
      location.pathname === '/reports/purchase-history'
    ) {
      return 'riwayat-transaksi';
    }
    if (location.pathname.startsWith('/reports/master/')) {
      return 'laporan-master';
    }
    return null;
  });

  const salesOpen = openSection === 'penjualan';
  const pengadaanOpen = openSection === 'pengadaan';
  const warehouseOpen = openSection === 'gudang';
  const financeOpen = openSection === 'keuangan';
  const sdmOpen = openSection === 'sdm';
  const reportOpen = openSection === 'laporan';
  const adminOpen = openSection === 'administrator';

  const handleToggleSection = (sectionKey) => {
    setOpenSection((prev) => (prev === sectionKey ? null : sectionKey));
  };

  // Accordion eksklusif: klik grup lain otomatis menutup grup yang sedang terbuka
  const handleToggleGroup = (groupKey) => {
    setOpenGroup((prev) => (prev === groupKey ? null : groupKey));
    if (groupKey !== 'gudang') {
      setOpenSubGroup(null);
    }
  };

  const handleToggleSubGroup = (subKey) => {
    setOpenSubGroup((prev) => (prev === subKey ? null : subKey));
  };

  const handleMainNavClick = () => {
    setOpenSection(null);
    setOpenGroup(null);
    setOpenSubGroup(null);
    setMobileOpen(false);
  };

  const renderNavLink = ({ to, label, icon: Icon, iconColor }) => (
    <NavLink
      key={to}
      to={to}
      end={to === '/'}
      onClick={handleMainNavClick}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
          isActive
            ? 'bg-brand-600 text-white shadow-md shadow-brand-600/30'
            : 'text-slate-300 hover:bg-white/10 hover:text-white'
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-white' : iconColor)} />
          <span className="truncate">{label}</span>
        </>
      )}
    </NavLink>
  );

  const sidebarContent = (
    <>
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src="/logo-farmasi.jpg"
            alt="Logo Farmasi"
            className="h-8 w-8 shrink-0 rounded-xl object-cover shadow-lg shadow-emerald-600/30 ring-1 ring-white/20"
          />
          <div className="min-w-0">
            <span
              title={currentUser?.org_name || 'PT. NISA FARMA GROUP'}
              className="block truncate text-[11px] font-bold leading-tight tracking-tight text-white"
            >
              {currentUser?.org_name || 'PT. NISA FARMA GROUP'}
            </span>
            <span className="block truncate text-[10px] text-indigo-300/80">
              {currentUser?.org_code ? `${currentUser.org_code} • ` : ''}
              Apotek &amp; Alkes Modern
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1.5 overflow-y-auto p-4">
        <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-indigo-300/60">
          Menu Utama
        </p>

        {visibleTopNav.map(renderNavLink)}

        {/* Menu Penjualan (Accordion Eksklusif) */}
        {visibleSales.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => handleToggleSection('penjualan')}
              className={cn(
                'flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
                isSalesPath
                  ? 'bg-white/10 text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              )}
            >
              <span className="flex items-center gap-3">
                <ShoppingCart className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>Penjualan</span>
              </span>
              {salesOpen ? (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronRight className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {salesOpen && (
              <div className="ml-4 mt-1 space-y-0.5 border-l border-white/10 pl-2.5">
                {visibleSales.map((item) => {
                  const ItemIcon = item.icon;
                  if (item.children) {
                    const isSubOpen = openGroup === item.key;
                    return (
                      <div key={item.key}>
                        <button
                          type="button"
                          onClick={() => handleToggleGroup(item.key)}
                          className={cn(
                            'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                            isSubOpen
                              ? 'bg-white/10 text-white'
                              : 'text-slate-300 hover:bg-white/5 hover:text-white'
                          )}
                        >
                          <span className="flex items-center gap-2">
                            <ItemIcon
                              className={cn(
                                'h-3.5 w-3.5 shrink-0',
                                item.iconColor || 'text-emerald-400'
                              )}
                            />
                            <span>{item.label}</span>
                          </span>
                          {isSubOpen ? (
                            <ChevronDown className="h-3 w-3 text-slate-400" />
                          ) : (
                            <ChevronRight className="h-3 w-3 text-slate-400" />
                          )}
                        </button>

                        {isSubOpen && (
                          <div className="ml-2.5 mt-0.5 space-y-0.5 border-l border-white/10 pl-2">
                            {item.children.length > 0 ? (
                              item.children.map((sub) => {
                                const SubIcon = sub.icon;
                                return (
                                  <NavLink
                                    key={sub.to}
                                    to={sub.to}
                                    end
                                    onClick={() => setMobileOpen(false)}
                                    className={({ isActive }) =>
                                      cn(
                                        'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                                        isActive
                                          ? 'bg-brand-600 font-semibold text-white shadow-sm'
                                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                      )
                                    }
                                  >
                                    {({ isActive }) => (
                                      <>
                                        <SubIcon
                                          className={cn(
                                            'h-3.5 w-3.5 shrink-0',
                                            isActive ? 'text-white' : sub.iconColor
                                          )}
                                        />
                                        <span className="truncate">{sub.label}</span>
                                      </>
                                    )}
                                  </NavLink>
                                );
                              })
                            ) : (
                              <p className="px-2.5 py-1 text-[11px] italic text-slate-500">
                                Segera hadir
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  }
                  return null;
                })}
              </div>
            )}
          </div>
        )}

        {/* Menu Pengadaan (Accordion Eksklusif + Ikon di Setiap Sub-Menu) */}
        {visibleProcurement.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => handleToggleSection('pengadaan')}
            className={cn(
              'flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
              isProcurementPath
                ? 'bg-white/10 text-white'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            )}
          >
            <span className="flex items-center gap-3">
              <Truck className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Pengadaan</span>
            </span>
            {pengadaanOpen ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {pengadaanOpen && (
            <div className="ml-4 mt-1 space-y-1 border-l border-white/10 pl-2.5">
              {visibleProcurement.map((group) => {
                const GroupIcon = group.icon;
                const isGroupOpen = openGroup === group.key;

                return (
                  <div key={group.key}>
                    <button
                      type="button"
                      onClick={() => handleToggleGroup(group.key)}
                      className={cn(
                        'flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold transition',
                        isGroupOpen
                          ? 'bg-white/10 text-white'
                          : 'text-indigo-200 hover:bg-white/5 hover:text-white'
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <GroupIcon className={cn('h-3.5 w-3.5 shrink-0', group.iconColor)} />
                        <span>{group.label}</span>
                      </span>
                      {isGroupOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                      )}
                    </button>

                    {isGroupOpen && (
                      <div className="mt-1 space-y-0.5 pl-2">
                        {group.children.map((item) => {
                          const ItemIcon = item.icon;

                          if (item.children) {
                            const isSubOpen = openSubGroup === item.key;
                            return (
                              <div key={item.key}>
                                <button
                                  type="button"
                                  onClick={() => handleToggleSubGroup(item.key)}
                                  className={cn(
                                    'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                                    isSubOpen
                                      ? 'bg-white/10 text-white'
                                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                  )}
                                >
                                  <span className="flex items-center gap-2">
                                    <ItemIcon className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                                    <span>{item.label}</span>
                                  </span>
                                  {isSubOpen ? (
                                    <ChevronDown className="h-3 w-3 text-slate-400" />
                                  ) : (
                                    <ChevronRight className="h-3 w-3 text-slate-400" />
                                  )}
                                </button>

                                {isSubOpen && (
                                  <div className="ml-2.5 mt-0.5 space-y-0.5 border-l border-white/10 pl-2">
                                    {item.children.map((sub) => {
                                      const SubIcon = sub.icon;
                                      return (
                                        <NavLink
                                          key={sub.to}
                                          to={sub.to}
                                          onClick={() => setMobileOpen(false)}
                                          className={({ isActive }) =>
                                            cn(
                                              'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                                              isActive
                                                ? 'bg-brand-600 font-semibold text-white shadow-sm'
                                                : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                            )
                                          }
                                        >
                                          <SubIcon
                                            className={cn(
                                              'h-3.5 w-3.5 shrink-0',
                                              sub.iconColor || 'text-cyan-400'
                                            )}
                                          />
                                          <span className="truncate">{sub.label}</span>
                                        </NavLink>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          }

                          return (
                            <NavLink
                              key={item.to}
                              to={item.to}
                              onClick={() => setMobileOpen(false)}
                              className={({ isActive }) =>
                                cn(
                                  'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                                  isActive
                                    ? 'bg-brand-600 font-semibold text-white shadow-sm'
                                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                )
                              }
                            >
                              <ItemIcon
                                className={cn(
                                  'h-3.5 w-3.5 shrink-0',
                                  item.iconColor || 'text-sky-400'
                                )}
                              />
                              <span className="truncate">{item.label}</span>
                            </NavLink>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* Menu Gudang (Accordion Eksklusif) */}
        {visibleWarehouse.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => handleToggleSection('gudang')}
            className={cn(
              'flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
              isWarehousePath
                ? 'bg-white/10 text-white'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            )}
          >
            <span className="flex items-center gap-3">
              <Warehouse className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Gudang</span>
            </span>
            {warehouseOpen ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {warehouseOpen && (
            <div className="ml-4 mt-1 space-y-0.5 border-l border-white/10 pl-2.5">
              {visibleWarehouse.map((item) => {
                const ItemIcon = item.icon;
                if (item.children) {
                  const isSubOpen = openGroup === item.key;
                  return (
                    <div key={item.key}>
                      <button
                        type="button"
                        onClick={() => handleToggleGroup(item.key)}
                        className={cn(
                          'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                          isSubOpen
                            ? 'bg-white/10 text-white'
                            : 'text-slate-300 hover:bg-white/5 hover:text-white'
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <ItemIcon
                            className={cn(
                              'h-3.5 w-3.5 shrink-0',
                              item.iconColor || 'text-cyan-400'
                            )}
                          />
                          <span>{item.label}</span>
                        </span>
                        {isSubOpen ? (
                          <ChevronDown className="h-3 w-3 text-slate-400" />
                        ) : (
                          <ChevronRight className="h-3 w-3 text-slate-400" />
                        )}
                      </button>

                      {isSubOpen && (
                        <div className="ml-2.5 mt-0.5 space-y-0.5 border-l border-white/10 pl-2">
                          {item.children.map((sub) => {
                            const SubIcon = sub.icon;
                            if (sub.children) {
                              const isNestedOpen = openSubGroup === sub.key;
                              return (
                                <div key={sub.key}>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSubGroup(sub.key)}
                                    className={cn(
                                      'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                                      isNestedOpen
                                        ? 'bg-white/10 text-white'
                                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                    )}
                                  >
                                    <span className="flex items-center gap-2">
                                      <SubIcon
                                        className={cn(
                                          'h-3.5 w-3.5 shrink-0',
                                          sub.iconColor || 'text-cyan-400'
                                        )}
                                      />
                                      <span>{sub.label}</span>
                                    </span>
                                    {isNestedOpen ? (
                                      <ChevronDown className="h-3 w-3 text-slate-400" />
                                    ) : (
                                      <ChevronRight className="h-3 w-3 text-slate-400" />
                                    )}
                                  </button>
                                  {isNestedOpen && (
                                    <div className="ml-2.5 mt-0.5 space-y-0.5 border-l border-white/10 pl-2">
                                      {sub.children.map((leaf) => {
                                        const LeafIcon = leaf.icon;
                                        return (
                                          <NavLink
                                            key={leaf.to}
                                            to={leaf.to}
                                            onClick={() => setMobileOpen(false)}
                                            className={({ isActive }) =>
                                              cn(
                                                'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                                                isActive
                                                  ? 'bg-brand-600 font-semibold text-white shadow-sm'
                                                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                              )
                                            }
                                          >
                                            <LeafIcon
                                              className={cn(
                                                'h-3.5 w-3.5 shrink-0',
                                                leaf.iconColor || 'text-cyan-400'
                                              )}
                                            />
                                            <span className="truncate">{leaf.label}</span>
                                          </NavLink>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            }
                            return (
                              <NavLink
                                key={sub.to}
                                to={sub.to}
                                onClick={() => setMobileOpen(false)}
                                className={({ isActive }) =>
                                  cn(
                                    'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                                    isActive
                                      ? 'bg-brand-600 font-semibold text-white shadow-sm'
                                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                  )
                                }
                              >
                                <SubIcon
                                  className={cn(
                                    'h-3.5 w-3.5 shrink-0',
                                    sub.iconColor || 'text-cyan-400'
                                  )}
                                />
                                <span className="truncate">{sub.label}</span>
                              </NavLink>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                        isActive
                          ? 'bg-brand-600 font-semibold text-white shadow-sm'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      )
                    }
                  >
                    <ItemIcon
                      className={cn('h-3.5 w-3.5 shrink-0', item.iconColor || 'text-emerald-400')}
                    />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* Menu Keuangan (Accordion Eksklusif) */}
        {visibleFinance.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => handleToggleSection('keuangan')}
            className={cn(
              'flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
              isFinancePath
                ? 'bg-white/10 text-white'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            )}
          >
            <span className="flex items-center gap-3">
              <Wallet className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Keuangan</span>
            </span>
            {financeOpen ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {financeOpen && (
            <div className="ml-4 mt-1 space-y-0.5 border-l border-white/10 pl-2.5">
              {visibleFinance.map((item) => {
                const ItemIcon = item.icon;
                if (item.children) {
                  const isSubOpen = openGroup === item.key;
                  return (
                    <div key={item.key}>
                      <button
                        type="button"
                        onClick={() => handleToggleGroup(item.key)}
                        className={cn(
                          'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                          isSubOpen
                            ? 'bg-white/10 text-white'
                            : 'text-slate-300 hover:bg-white/5 hover:text-white'
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <ItemIcon
                            className={cn(
                              'h-3.5 w-3.5 shrink-0',
                              item.iconColor || 'text-emerald-400'
                            )}
                          />
                          <span>{item.label}</span>
                        </span>
                        {isSubOpen ? (
                          <ChevronDown className="h-3 w-3 text-slate-400" />
                        ) : (
                          <ChevronRight className="h-3 w-3 text-slate-400" />
                        )}
                      </button>

                      {isSubOpen && (
                        <div className="ml-2.5 mt-0.5 space-y-0.5 border-l border-white/10 pl-2">
                          {item.children.length > 0 ? (
                            item.children.map((sub) => {
                              const SubIcon = sub.icon;
                              return (
                                <NavLink
                                  key={sub.to}
                                  to={sub.to}
                                  onClick={() => setMobileOpen(false)}
                                  className={({ isActive }) =>
                                    cn(
                                      'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                                      isActive
                                        ? 'bg-brand-600 font-semibold text-white shadow-sm'
                                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                    )
                                  }
                                >
                                  {({ isActive }) => (
                                    <>
                                      <SubIcon
                                        className={cn(
                                          'h-3.5 w-3.5 shrink-0',
                                          isActive ? 'text-white' : sub.iconColor
                                        )}
                                      />
                                      <span className="truncate">{sub.label}</span>
                                    </>
                                  )}
                                </NavLink>
                              );
                            })
                          ) : (
                            <p className="px-2.5 py-1 text-[11px] italic text-slate-500">
                              Segera hadir
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                }
                return null;
              })}
            </div>
          )}
        </div>
        )}

        {/* Menu SDM (Accordion Eksklusif) */}
        {visibleSdm.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => handleToggleSection('sdm')}
              className={cn(
                'flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
                isSdmPath
                  ? 'bg-white/10 text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              )}
            >
              <span className="flex items-center gap-3">
                <Users className="h-4 w-4 shrink-0 text-pink-400" />
                <span>SDM</span>
              </span>
              {sdmOpen ? (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronRight className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {sdmOpen && (
              <div className="ml-4 mt-1 space-y-0.5 border-l border-white/10 pl-2.5">
                {visibleSdm.map((item) => {
                  const ItemIcon = item.icon;
                  if (item.children) {
                    const isSubOpen = openGroup === item.key;
                    return (
                      <div key={item.key}>
                        <button
                          type="button"
                          onClick={() => handleToggleGroup(item.key)}
                          className={cn(
                            'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                            isSubOpen
                              ? 'bg-white/10 text-white'
                              : 'text-slate-300 hover:bg-white/5 hover:text-white'
                          )}
                        >
                          <span className="flex items-center gap-2">
                            <ItemIcon
                              className={cn(
                                'h-3.5 w-3.5 shrink-0',
                                item.iconColor || 'text-pink-400'
                              )}
                            />
                            <span>{item.label}</span>
                          </span>
                          {isSubOpen ? (
                            <ChevronDown className="h-3 w-3 text-slate-400" />
                          ) : (
                            <ChevronRight className="h-3 w-3 text-slate-400" />
                          )}
                        </button>

                        {isSubOpen && (
                          <div className="ml-2.5 mt-0.5 space-y-0.5 border-l border-white/10 pl-2">
                            {item.children.length > 0 ? (
                              item.children.map((sub) => {
                                const SubIcon = sub.icon;
                                return (
                                  <NavLink
                                    key={sub.to}
                                    to={sub.to}
                                    end
                                    onClick={() => setMobileOpen(false)}
                                    className={({ isActive }) =>
                                      cn(
                                        'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                                        isActive
                                          ? 'bg-brand-600 font-semibold text-white shadow-sm'
                                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                      )
                                    }
                                  >
                                    {({ isActive }) => (
                                      <>
                                        <SubIcon
                                          className={cn(
                                            'h-3.5 w-3.5 shrink-0',
                                            isActive ? 'text-white' : sub.iconColor
                                          )}
                                        />
                                        <span className="truncate">{sub.label}</span>
                                      </>
                                    )}
                                  </NavLink>
                                );
                              })
                            ) : (
                              <p className="px-2.5 py-1 text-[11px] italic text-slate-500">
                                Segera hadir
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  }
                  return null;
                })}
              </div>
            )}
          </div>
        )}

        {/* Menu Laporan (Accordion Eksklusif) */}
        {visibleReports.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => handleToggleSection('laporan')}
            className={cn(
              'flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
              isReportPath
                ? 'bg-white/10 text-white'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            )}
          >
            <span className="flex items-center gap-3">
              <BarChart3 className="h-4 w-4 shrink-0 text-sky-400" />
              <span>Laporan</span>
            </span>
            {reportOpen ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {reportOpen && (
            <div className="ml-4 mt-1 space-y-0.5 border-l border-white/10 pl-2.5">
              {visibleReports.map((item) => {
                const Icon = item.icon;
                if (item.children) {
                  const isSubOpen = openSubGroup === item.key;
                  return (
                    <div key={item.key}>
                      <button
                        type="button"
                        onClick={() => handleToggleSubGroup(item.key)}
                        className={cn(
                          'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                          isSubOpen
                            ? 'bg-white/10 text-white'
                            : 'text-slate-300 hover:bg-white/5 hover:text-white'
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <Icon
                            className={cn(
                              'h-3.5 w-3.5 shrink-0',
                              item.iconColor || 'text-amber-400'
                            )}
                          />
                          <span>{item.label}</span>
                        </span>
                        {isSubOpen ? (
                          <ChevronDown className="h-3 w-3 text-slate-400" />
                        ) : (
                          <ChevronRight className="h-3 w-3 text-slate-400" />
                        )}
                      </button>

                      {isSubOpen && (
                        <div className="ml-2.5 mt-0.5 space-y-0.5 border-l border-white/10 pl-2">
                          {item.children.map((sub) => {
                            const SubIcon = sub.icon;
                            return (
                              <NavLink
                                key={sub.to}
                                to={sub.to}
                                onClick={() => setMobileOpen(false)}
                                className={({ isActive }) =>
                                  cn(
                                    'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                                    isActive
                                      ? 'bg-brand-600 font-semibold text-white shadow-sm'
                                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                  )
                                }
                              >
                                <SubIcon
                                  className={cn(
                                    'h-3.5 w-3.5 shrink-0',
                                    sub.iconColor || 'text-sky-400'
                                  )}
                                />
                                <span className="truncate">{sub.label}</span>
                              </NavLink>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                        isActive
                          ? 'bg-brand-600 font-semibold text-white shadow-sm'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      )
                    }
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* Menu Administrator (Accordion Eksklusif) */}
        {visibleAdmin.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => handleToggleSection('administrator')}
            className={cn(
              'flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
              isAdminPath
                ? 'bg-white/10 text-white'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            )}
          >
            <span className="flex items-center gap-3">
              <Settings className="h-4 w-4 shrink-0 text-purple-400" />
              <span>Administrator</span>
            </span>
            {adminOpen ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {adminOpen && (
            <div className="ml-4 mt-1 space-y-0.5 border-l border-white/10 pl-2.5">
              {visibleAdmin.map(({ to, label, icon: Icon, iconColor }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                      isActive
                        ? 'bg-brand-600 font-semibold text-white shadow-sm'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={cn('h-3.5 w-3.5 shrink-0', isActive ? 'text-white' : iconColor)}
                      />
                      <span className="truncate">{label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          )}
        </div>
        )}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-4">
        <div className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5">
          <button
            type="button"
            onClick={() => setIsUserInfoOpen(true)}
            title="Lihat Informasi Pengguna"
            className="flex min-w-0 flex-1 items-center gap-3 text-left transition hover:opacity-90"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-indigo-200 ring-1 ring-brand-400/40">
              <User className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">{currentUser?.name}</p>
              <p className="truncate text-[11px] text-indigo-300/80">{roleMeta.label}</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/login', { replace: true });
            }}
            title="Keluar (Logout)"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-300"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 flex-col bg-gradient-to-b from-slate-900 via-indigo-950 to-slate-900 text-slate-300 shadow-xl lg:flex">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-64 flex-col bg-gradient-to-b from-slate-900 via-indigo-950 to-slate-900 text-slate-300 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-indigo-100/80 bg-white/80 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold text-slate-800">
                Sistem Informasi Manajemen Apotek Modern
              </h1>
              <span className="hidden items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-600/20 md:inline-flex">
                <Building2 className="h-3 w-3" />
                {activeRole === 'Admin' || activeRole === 'Owner'
                  ? 'Semua Cabang (Pusat)'
                  : currentUser?.org_name || 'Lokasi Belum Diatur'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Switcher Lokasi Tugas ala OWL */}
            <div className="flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs">
              <Building2 className="h-3.5 w-3.5 text-sky-600" />
              <select
                value={currentUser?.org_id || ''}
                onChange={(e) => {
                  const nextOrgId = e.target.value;
                  if (String(nextOrgId) === String(currentUser?.org_id || '')) return;
                  const targetOrg = organizations.find((o) => String(o.id) === String(nextOrgId));
                  const label = targetOrg ? targetOrg.name : 'Semua Cabang';
                  setPendingOrgSwitch({ id: nextOrgId, label });
                }}
                aria-label="Pindah Lokasi Tugas"
                title={currentUser?.org_name || 'Pilih Lokasi Tugas'}
                className="max-w-[210px] truncate bg-transparent font-bold text-sky-900 outline-none"
              >
                {(activeRole === 'Admin' || activeRole === 'Owner') && (
                  <option value="">Semua Cabang</option>
                )}
                {organizations
                  .filter((org) => {
                    if (org.org_type !== 'CABANG') return false;
                    if (allowedOrgIds && allowedOrgIds.length > 0) {
                      return allowedOrgIds.includes(Number(org.id));
                    }
                    if (activeRole === 'Admin' || activeRole === 'Owner') return true;
                    return Number(org.id) === Number(currentUser?.org_id);
                  })
                  .map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-brand-600" />
              <span className="hidden font-medium text-slate-500 md:inline">Jabatan:</span>
              <select
                value={activeRole}
                onChange={(e) => switchRole(e.target.value)}
                aria-label="Simulasi Jabatan RBAC"
                className="bg-transparent font-semibold text-slate-800 outline-none"
              >
                {ROLE_LIST.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.shortLabel}
                  </option>
                ))}
              </select>
            </div>
            <div className="hidden items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 sm:flex">
              <Calendar className="h-3.5 w-3.5" />
              {formatDate(new Date(), 'EEEE, dd MMM yyyy')}
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Toko Buka
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
              aria-label="Ganti Tema Gelap/Terang"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Terang</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">Gelap</span>
                </>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          {hasPageAccess ? (
            <Outlet />
          ) : (
            <div className="mx-auto mt-12 max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-card">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900">Akses Ditolak (403)</h2>
              <p className="mt-2 text-sm text-slate-600">
                Jabatan <span className="font-semibold text-slate-900">{roleMeta.label}</span> tidak
                memiliki izin untuk membuka halaman ini.
              </p>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="mt-5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Kembali ke Dashboard
              </button>
            </div>
          )}
        </main>
      </div>

      {/* Modal Informasi Pengguna (OWL Style) */}
      {isUserInfoOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => setIsUserInfoOpen(false)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-3">
              <h3 className="text-sm font-bold italic text-slate-800">Informasi Pengguna</h3>
              <button
                type="button"
                onClick={() => setIsUserInfoOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 text-xs">
              <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-100 to-slate-200 text-slate-500 shadow-inner">
                <User className="h-11 w-11" />
              </div>

              {/* Section 1: Data Pengguna */}
              <div className="rounded bg-sky-100/80 px-2.5 py-1 text-center text-[11px] font-bold italic text-slate-800">
                Data Pengguna
              </div>
              <table className="mt-2 w-full text-xs">
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="w-28 py-1.5 text-slate-500">ID User</td>
                    <td className="w-3 py-1.5 text-slate-400">:</td>
                    <td className="py-1.5 font-mono font-bold text-slate-800">
                      USR-{String(currentUser?.id || 0).padStart(4, '0')}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-slate-500">Username</td>
                    <td className="py-1.5 text-slate-400">:</td>
                    <td className="py-1.5 font-semibold text-slate-800">
                      {currentUser?.username || String(currentUser?.email || '').split('@')[0]}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-slate-500">Email</td>
                    <td className="py-1.5 text-slate-400">:</td>
                    <td className="py-1.5 text-slate-700">{currentUser?.email || '-'}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-slate-500">Lokasi Tugas</td>
                    <td className="py-1.5 text-slate-400">:</td>
                    <td className="py-1.5 font-semibold text-slate-800">
                      {currentUser?.org_name
                        ? `${currentUser.org_code ? `${currentUser.org_code} - ` : ''}${currentUser.org_name}`
                        : 'Semua Cabang (Pusat)'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-slate-500">Admin</td>
                    <td className="py-1.5 text-slate-400">:</td>
                    <td className="py-1.5 font-semibold text-slate-800">
                      {activeRole === 'Admin' ? 'Yes' : 'No'}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Section 2: Data Karyawan & Jabatan */}
              <div className="mt-3 rounded bg-sky-100/80 px-2.5 py-1 text-center text-[11px] font-bold italic text-slate-800">
                Data Karyawan &amp; Hak Akses
              </div>
              <table className="mt-2 w-full text-xs">
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="w-28 py-1.5 text-slate-500">Nama</td>
                    <td className="w-3 py-1.5 text-slate-400">:</td>
                    <td className="py-1.5 font-semibold text-slate-800">{currentUser?.name}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-slate-500">Jabatan</td>
                    <td className="py-1.5 text-slate-400">:</td>
                    <td className="py-1.5 font-semibold text-slate-800">{roleMeta.label}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-slate-500">Role</td>
                    <td className="py-1.5 text-slate-400">:</td>
                    <td className="py-1.5 font-bold text-blue-700">{roleMeta.shortLabel}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-slate-500">Status</td>
                    <td className="py-1.5 text-slate-400">:</td>
                    <td className="py-1.5 font-semibold text-emerald-700">
                      {currentUser?.status || 'Aktif'}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Section 3: Account Periode */}
              <div className="mt-3 rounded bg-sky-100/80 px-2.5 py-1 text-center text-[11px] font-bold italic text-slate-800">
                Account Periode
              </div>
              <table className="mt-2 w-full text-xs">
                <tbody>
                  <tr>
                    <td className="w-28 py-1.5 text-slate-500">Aktif</td>
                    <td className="w-3 py-1.5 text-slate-400">:</td>
                    <td className="py-1.5 font-mono font-bold text-slate-800">
                      {new Date().toISOString().slice(0, 7)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Pindah Lokasi Tugas */}
      {pendingOrgSwitch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-600">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Konfirmasi Pindah Lokasi Tugas</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Anda yakin ingin pindah lokasi ke{' '}
                  <span className="font-bold text-slate-900">{pendingOrgSwitch.label}</span>?
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Setelah memilih Yes, sesi Anda akan otomatis logout agar dapat login ulang di
                  lokasi baru.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={switchingOrg}
                onClick={() => setPendingOrgSwitch(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                No, Batal
              </button>
              <button
                type="button"
                disabled={switchingOrg}
                onClick={async () => {
                  setSwitchingOrg(true);
                  try {
                    const label = await switchOrganization(pendingOrgSwitch.id);
                    setPendingOrgSwitch(null);
                    toast.success(`Lokasi tugas diubah ke ${label}. Silakan login ulang.`);
                    navigate('/login', { replace: true });
                  } catch {
                    toast.error('Gagal memindahkan lokasi tugas');
                  } finally {
                    setSwitchingOrg(false);
                  }
                }}
                className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                {switchingOrg ? 'Memproses...' : 'Yes, Pindah & Logout'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
