import {render,screen} from '@testing-library/react';
import {it,expect} from 'vitest';
import {DeckWarnings} from '../DeckWarnings';
it('cards_warning_paths visible generation summary',()=>{
 render(<DeckWarnings warnings={[{code:'STATS_CARDS_PRESENT',slideCount:2,cardCount:3}]} />);
 expect(screen.getByRole('alert')).toHaveTextContent('STATS_CARDS_PRESENT: 2 stats slides contain 3 PPT Builder cards');
 expect(screen.getByRole('alert')).toHaveTextContent('Use Central Values does not change those decks');
});
