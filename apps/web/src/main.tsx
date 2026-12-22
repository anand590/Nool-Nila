import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { WishlistProvider } from './context/WishlistContext';
import { App } from './app/App';
import './styles/index.css';

class PageBoundary extends React.Component<React.PropsWithChildren, {failed:boolean}> {
  state = {failed:false};

  static getDerivedStateFromError() {
    return {failed:true};
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" className="mx-auto max-w-lg p-8 text-center space-y-5">
        <h1 className="font-serif text-2xl text-brand-maroon">This page couldn’t load</h1>
        <p>Check your connection and try again.</p>
        <button className="rounded bg-brand-maroon px-5 py-3 text-white" onClick={() => window.location.reload()}>
          Reload page
        </button>
        <a href="/shop" className="block underline">Browse all sarees</a>
      </main>
    );
  }
}

// Native capture covers thumbnails, gallery images and failed remote sources.
document.addEventListener('error', event => {
  const image=event.target;
  const fallback='/images/sarees/default.svg';
  if(image instanceof HTMLImageElement && image.getAttribute('src')!==fallback){
    image.removeAttribute('srcset');
    image.src=fallback;
  }
},true);

if('serviceWorker' in navigator && import.meta.env.PROD)void navigator.serviceWorker.register('/sw.js').catch(()=>{});
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2, // 2 minutes
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PageBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <CartProvider>
              <WishlistProvider>
                <App />
              </WishlistProvider>
            </CartProvider>
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </PageBoundary>
  </React.StrictMode>
);
