# SignInMobilePage

Signing in on a phone: start, code, wrong code.

The same components as the desktop pages: `AuthLayout` changes shape by width. Everything stays above the keyboard. Inputs are 16px, so iOS doesn’t zoom in on focus.

## Example

`Auth` is `AuthLayout` with the sample brand, `cli` is the sample request, and `Phone` is a mockup frame; all are defined in `preview.html`.

```jsx
return <Board><Phone><SignInCard app="Relay" terms={terms} providers={[{id:'google',label:'Continue with Google',lastUsed:true}]}/></Phone><Phone keys><EmailCodeCard email={me} defaultCode="481" caret/></Phone><Phone keys><EmailCodeCard email={me} defaultCode="481920" resendIn={0} error="That code isn’t right. 3 tries left."/></Phone></Board>
```
