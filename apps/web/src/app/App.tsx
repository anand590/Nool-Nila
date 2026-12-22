import {Discover} from '../Discover';
import React from 'react';
import { Routes, Route, Outlet } from 'react-router-dom';
import { AnnouncementBar } from '../components/layout/AnnouncementBar';
import { Header } from '../components/layout/Header';
import { Footer } from '../components/layout/Footer';
import { CartDrawer } from '../components/layout/CartDrawer';
import { WhatsAppButton } from '../components/ui/WhatsAppButton';

// Storefront Pages
import { HomePage } from '../pages/HomePage';
import { ShopPage } from '../pages/ShopPage';
import { CollectionPage } from '../pages/CollectionPage';
const ProductDetailPage=React.lazy(()=>import('../pages/ProductDetailPage').then(m=>({default:m.ProductDetailPage})));
import { CartPage } from '../pages/CartPage';
const CheckoutPage=React.lazy(()=>import('../pages/CheckoutPage').then(m=>({default:m.CheckoutPage})));
import { OrderConfirmationPage } from '../pages/OrderConfirmationPage';
import { WishlistPage } from '../pages/WishlistPage';

// Auth Pages
import { LoginPage } from '../pages/auth/LoginPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage';
import { AccountPage } from '../pages/account/AccountPage';
const OrderHistoryPage=React.lazy(()=>import('../pages/account/OrderHistoryPage').then(m=>({default:m.OrderHistoryPage})));

// Static Policy Pages
import {
  AboutPage,
  ContactPage,
  ShippingPolicyPage,
  ReturnsPolicyPage,
  PrivacyPolicyPage,
  TermsPage,
} from '../pages/static/StaticPages';
import { NotFoundPage } from '../pages/NotFoundPage';

// Admin Pages
import { AdminLayout } from '../pages/admin/AdminLayout';
import {AccountSettings,AccessDenied} from '../pages/account/AccountSettings';
import {TokenPage} from '../pages/auth/TokenPage';
import {ResendVerification} from '../pages/auth/ResendVerification';
import {FirstLoginPage} from '../pages/auth/FirstLoginPage';
const workspacePage=(name:'Overview'|'UsersPage'|'RolesPage'|'AnalyticsPage'|'AuditPage')=>React.lazy(()=>import('../pages/admin/WorkspacePages').then(m=>({default:m[name]})));
const Overview=workspacePage('Overview'), UsersPage=workspacePage('UsersPage'), RolesPage=workspacePage('RolesPage'), AnalyticsPage=workspacePage('AnalyticsPage'), AuditPage=workspacePage('AuditPage');
const AdminProductsPage=React.lazy(()=>import('../pages/admin/AdminProductsPage').then(m=>({default:m.AdminProductsPage})));
const AdminOrdersPage=React.lazy(()=>import('../pages/admin/AdminOrdersPage').then(m=>({default:m.AdminOrdersPage})));
const AdminInventoryPage=React.lazy(()=>import('../pages/admin/AdminInventoryPage').then(m=>({default:m.AdminInventoryPage})));
const AdminCategoriesPage=React.lazy(()=>import('../pages/admin/AdminCategoriesPage').then(m=>({default:m.AdminCategoriesPage})));
const Business=React.lazy(()=>import('../pages/admin/Business'));
const AdminSettingsPage=React.lazy(()=>import('../pages/admin/AdminSettingsPage').then(m=>({default:m.AdminSettingsPage})));

// Storefront Shell with Announcement, Header, Footer, and WhatsApp Widget
const StorefrontLayout: React.FC = () => {
  return (
    <div className="min-h-screen flex flex-col bg-brand-ivory text-brand-charcoal">
      <AnnouncementBar />
      <Header /><Discover/>
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <CartDrawer />
      <WhatsAppButton variant="floating" />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <React.Suspense fallback={<p role="status" className="p-8">Loading workspace…</p>}><Routes>
      {/* Customer Storefront Routes */}
      <Route element={<StorefrontLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/shop" element={<ShopPage />} />
        <Route path="/collections/:slug" element={<CollectionPage />} />
        <Route path="/products/:slug" element={<ProductDetailPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/orders/confirmation/:id" element={<OrderConfirmationPage />} />
        <Route path="/wishlist" element={<WishlistPage />} />

        {/* Customer Auth & Account */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/first-login" element={<FirstLoginPage/>}/>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/account/settings" element={<AccountSettings/>}/>
        <Route path="/access-denied" element={<AccessDenied/>}/>
        <Route path="/resend-verification" element={<ResendVerification/>}/>
        <Route path="/verify-email" element={<TokenPage mode="verify"/>}/>
        <Route path="/reset-password" element={<TokenPage mode="reset"/>}/>
        <Route path="/account/orders" element={<OrderHistoryPage />} />

        {/* Static Policies */}
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/shipping-policy" element={<ShippingPolicyPage />} />
        <Route path="/returns-policy" element={<ReturnsPolicyPage />} />
        <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
        <Route path="/terms" element={<TermsPage />} />

        {/* 404 Catch-All */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Admin Dashboard Protected Routes */}
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<Overview/>}/>
        <Route path="users" element={<UsersPage/>}/>
        <Route path="roles" element={<RolesPage/>}/>
        <Route path="analytics" element={<AnalyticsPage/>}/>
        <Route path="audit" element={<AuditPage/>}/>
        <Route path="products" element={<AdminProductsPage />} />
        <Route path="orders" element={<AdminOrdersPage />} />
        <Route path="inventory" element={<AdminInventoryPage />} />
        <Route path="categories" element={<AdminCategoriesPage />} />
        <Route path="business" element={<Business/>}/><Route path="settings" element={<AdminSettingsPage />} />
      </Route>
    </Routes></React.Suspense>
  );
};

