import {render,screen,waitFor,fireEvent} from '@testing-library/react';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import type {SlideDefinition} from '@/hooks/useSlideDefinitions';
const m=vi.hoisted(()=>({save:vi.fn(),fetch:vi.fn()}));
vi.mock('@/hooks/useSlideDefinitions',()=>({useUpdateSlide:()=>({isPending:false,mutateAsync:m.save})}));
vi.mock('@/hooks/useSlideSchemas',()=>({useSchemaForSlide:()=>({schema:{fields:[{key:'stats',label:'Stats',type:'stat_list'}]},isLoading:false,error:null})}));
import {SlideContentPanel} from '../SlideContentPanel';
const config={stats:[{value:' 01,002 ',label:'EXACT'}]};
const slide={id:'stats',chapterId:'fixture',slideKey:'slide_28_global_stats',label:'Global',slideType:'DATA_DRIVEN',section:'Stats',templateKey:'stats',displayOrder:28,isEnabled:true,isCustom:false,masterLayoutId:null,config} as SlideDefinition;
beforeEach(()=>{m.fetch.mockReset();m.save.mockReset();vi.stubGlobal('fetch',m.fetch);});
afterEach(()=>vi.unstubAllGlobals());
function load(cardsPresent=false,available=true){m.fetch.mockResolvedValue(new Response(JSON.stringify({data:{config,statsConfigVersion:3,cardsPresent,centralStats:{available,revision:4,globalStats:[{value:'999',label:'Central'}]}}})));render(<SlideContentPanel slide={slide} chapterId="fixture" open onOpenChange={()=>{}} />);}
it('no_cards_parity editor preserves flagless exact rows',async()=>{
 load();await waitFor(()=>expect(screen.getByLabelText('Stat 1 value')).toHaveValue(' 01,002 '));expect(screen.getByLabelText('Stat 1 label')).toHaveValue('EXACT');expect(m.save).not.toHaveBeenCalled();
});
it('cards_warning_paths editor displays authorized saved-draft presence',async()=>{
 load(true);expect(await screen.findByText(/STATS_CARDS_PRESENT:/)).toHaveTextContent('Use Central Values will not change the deck');expect(m.save).not.toHaveBeenCalled();
});
it('load failure disables save without inventing editable fallback',async()=>{
 m.fetch.mockRejectedValue(new Error('Load failed'));render(<SlideContentPanel slide={slide} chapterId="fixture" open onOpenChange={()=>{}} />);await screen.findByText('Load failed');expect(screen.getByRole('button',{name:'Save'})).toBeDisabled();expect(m.save).not.toHaveBeenCalled();
});
it('keeps custom edits available but blocks switching to an unavailable central source',async()=>{
 load(false,false);await screen.findByLabelText('Stat 1 value');
 expect(screen.getByText(/Central values are unavailable/)).toBeVisible();
 expect(screen.getByRole('button',{name:/Central Values.*Standard platform/})).toBeDisabled();
 fireEvent.change(screen.getByLabelText('Stat 1 value'),{target:{value:' 02,003 '}});
 expect(screen.getByRole('button',{name:'Save'})).toBeEnabled();
});
