import { Columns } from './Columns/config'
import { CtaBand } from './CtaBand/config'
import { Documents } from './Documents/config'
import { Donate } from './Donate/config'
import { EventFeed } from './EventFeed/config'
import { EventsList } from './EventsList/config'
import { Hero } from './Hero/config'
import { JoinOptions } from './JoinOptions/config'
import { JumpBar } from './JumpBar/config'
import { PageIntro } from './PageIntro/config'
import { People } from './People/config'
import { Press } from './Press/config'
import { Prose } from './Prose/config'
import { Quote } from './Quote/config'
import { SectionHeadingBlock } from './SectionHeading/config'
import { Supporters } from './Supporters/config'
import { Timeline } from './Timeline/config'
import { Values } from './Values/config'
import { Workshops } from './Workshops/config'

/**
 * All MakerSpace Bonn content blocks. Drop into a `blocks` layout field:
 *
 *   import { msbBlocks } from '@/blocks'
 *   { name: 'layout', type: 'blocks', blocks: msbBlocks }
 */
export const msbBlocks = [
  Hero,
  PageIntro,
  JumpBar,
  EventFeed,
  Workshops,
  CtaBand,
  EventsList,
  JoinOptions,
  Prose,
  SectionHeadingBlock,
  People,
  Press,
  Documents,
  Donate,
  Supporters,
  Columns,
  Quote,
  Timeline,
  Values,
]

export {
  Columns,
  CtaBand,
  Documents,
  Donate,
  EventFeed,
  EventsList,
  Hero,
  JoinOptions,
  JumpBar,
  PageIntro,
  People,
  Press,
  Prose,
  Quote,
  SectionHeadingBlock,
  Supporters,
  Timeline,
  Values,
  Workshops,
}
