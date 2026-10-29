import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MagazinesView } from './MagazinesView';
const request=vi.hoisted(()=>vi.fn());
vi.mock('../lib/magazinePurchases',()=>({MAGAZINE_SALES_ENABLED:true}));
vi.mock('../lib/magazines',async original=>({...await original<typeof import('../lib/magazines')>(),magazineRequest:request}));
vi.mock('../supabase',()=>({supabase:{auth:{getSession:vi.fn()}}}));
vi.mock('../components/study/BookletPurchaseCard',()=>({BookletPurchaseCard:()=> <div>Purchase controls · ₹49</div>}));
afterEach(()=>{cleanup();vi.unstubAllGlobals()});
it('uses the existing reader layout with a purchase card and no invitation checks',async()=>{
 vi.stubGlobal('URL',Object.assign(URL,{createObjectURL:()=> 'blob:fixture',revokeObjectURL:vi.fn()}));
 request.mockImplementation((path:string)=>path==='/magazines'?Promise.resolve({items:[{slug:'october-2026',title:'October booklet',page_count:44,sample_pages:4}]}):Promise.resolve(new Blob(['image'])));
 render(<MagazinesView user={null} onSignIn={vi.fn()}/>);
 await screen.findByText('Purchase controls · ₹49');
 expect(screen.getByRole('region',{name:'Sample reader'})).toBeInTheDocument();
 expect(screen.getByRole('link',{name:'Buy booklet · ₹49'})).toHaveAttribute('href','#magazine-access');
 expect(screen.queryByText(/invite two friends/i)).not.toBeInTheDocument();
 expect(request.mock.calls.some(([path])=>/access|referrals/.test(path))).toBe(false);
});
