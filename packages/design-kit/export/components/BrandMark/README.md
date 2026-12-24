# BrandMark

Another company’s logo, as supplied or in one color.

Pass the company’s own file, never a redrawn one. `mono` paints its shape in the color of the text around it, so it follows the theme and the button. The file needs a transparent background, or `mono` shows a solid block. Check the company’s rules before using `mono`: Google, for one, doesn’t allow a single-color G on its sign-in button. The logo here is made up.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `src` (required) | `string` | An SVG or PNG address, or a data URL |
| `mono` | `boolean` |  |
| `name` | `string` | For screen readers. Leave out when the label already says it |
| `size` | `number` | 18 by default. Inside a Button it follows the button’s size |

## Example

```jsx
const logo='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#f3a712" d="M2 11 7 2l5 9z"/><path fill="#d1495b" d="M14 2h8v9h-8z"/><path fill="#2e86ab" d="M2 13.500h20a10 8.500 0 0 1-20 0z"/></svg>');
const Row=({l,mono})=><><span className="ls-muted">{l}</span><BrandMark src={logo} mono={mono} name="Sample" size={32}/><Button size="touch" variant="raised" mark={<BrandMark src={logo} mono={mono}/>}>Continue with Sample</Button><Button size="touch" variant="primary" mark={<BrandMark src={logo} mono={mono}/>}>Continue with Sample</Button></>;
return <div className="ls-demo" style={{display:'grid',gridTemplateColumns:'90px 40px auto auto',justifyContent:'start',gap:'16px 20px',alignItems:'center'}}><Row l="As supplied"/><Row l="One color" mono/></div>
```
