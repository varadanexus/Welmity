import {ImageResponse} from 'next/og';

// One static, first-party card; no URL parameters, patient data or external artwork.
export const dynamic='force-static';
export function GET(){
  return new ImageResponse(
    <div style={{display:'flex',flexDirection:'column',justifyContent:'center',width:'100%',height:'100%',padding:90,background:'#063e42',color:'#fff',borderLeft:'22px solid #7ed6c6'}}>
      <div style={{fontSize:46,letterSpacing:10,color:'#9fe4d7'}}>WELMITY</div>
      <div style={{fontSize:84,marginTop:52}}>Beyond Borders.</div>
      <div style={{fontSize:84}}>Closer to Care.</div>
      <div style={{fontSize:32,marginTop:50,color:'#c2ebe5'}}>International patient support for treatment in India</div>
    </div>,{width:1200,height:630});
}