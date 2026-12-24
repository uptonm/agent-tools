# ConsentScreen

Asks a person to let an app or device in.

List what it can do in plain words, then what it can’t. Both buttons are the same size. Show which account is signed in. For a device, pass `details` (which device, where, when) and a `warning` to refuse anything they didn’t start.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `app` (required) | `{ name: string; icon?: string; src?: string; color?: string }` |  |
| `service` (required) | `same` |  |
| `title` | `string` | “Let App use your Service?” by default |
| `user` (required) | `string` |  |
| `details` | `{ label: string; value: node }[]` |  |
| `allows` (required) | `{ title: string; detail?: string; icon?: string }[]` |  |
| `denies` | `same` |  |
| `warning` | `node` | Above the list, so it shows before the buttons on any screen |
| `duration` | `node` | How long access lasts |
| `onAllow` | `fn` |  |
| `onDeny` | `fn` |  |
| `allowLabel` | `string` |  |
| `denyLabel` | `string` |  |
| `note` | `node` | Last line |
| `busy` | `boolean` |  |

## Example

```jsx
<div className="ls-demo" style={{background:'var(--bg-base)',flexWrap:'nowrap',alignItems:'flex-start',gap:16}}><ConsentScreen app={{name:'Trip planner',icon:'compass',color:'var(--teal)'}} service={{name:'Calendar',icon:'calendar',color:'var(--info)'}} user="dana@relay.example" allows={[{title:'See your events',detail:'Titles, times, places and guests',icon:'eye'},{title:'Create and change events',detail:'It asks you before each one',icon:'pencil'}]} denies={[{title:'Can’t delete events or share your calendar'}]} duration={<Select aria-label="Duration" defaultValue="30" options={[{value:'1',label:'Allow for 1 hour'},{value:'30',label:'Allow for 30 days'},{value:'0',label:'Allow until I remove it'}]}/>}/><ConsentScreen app={{name:'Relay CLI',icon:'terminal'}} service={{name:'Relay',icon:'layers',color:'var(--accent)'}} title="Connect Relay CLI?" user="dana@relay.example" details={[{label:'Device',value:'dana-studio, macOS'},{label:'Location',value:'Boston, MA'},{label:'Asked',value:'Just now'}]} allows={[{title:'See your agents and their runs',icon:'eye'},{title:'Approve and deny requests as you',icon:'check'}]} denies={[{title:'Can’t change billing or invite people'}]} warning="Did you just start this? If someone sent you the code, don’t connect." denyLabel="Don’t connect" allowLabel="Connect" note="Disconnect it any time in Devices."/></div>
```
