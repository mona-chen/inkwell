# frozen_string_literal: true

module Convert
  # The homepage of a Convert site until its owner publishes one: the business name at poster
  # scale over a slow field of light. One self-contained document. The palette follows the
  # site, so a business keeps its colours and two sites rarely look alike.
  module ComingSoonPage
    # Shadow, body and light of the backdrop, as RGB hex.
    PALETTES = [
      %w[#06201a #14614a #d3ee9b],
      %w[#260c07 #ad3518 #ffbf85],
      %w[#04192e #17598c #9fe0ee],
      %w[#1d0a26 #7a2870 #ffae9c],
      %w[#080e3d #2a43c9 #b4c5ff],
      %w[#1f1606 #8a5c14 #ffdf98]
    ].freeze

    SCRIPT = <<~JS
      (function(){
        var c=document.querySelector('canvas'),g=c.getContext('webgl',{antialias:false,powerPreference:'low-power'});if(!g)return;
        var still=matchMedia('(prefers-reduced-motion:reduce)');
        var f='precision highp float;uniform vec2 r;uniform float t;uniform vec3 a,b,d;'+
        'float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}'+
        'float n(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}'+
        'void main(){vec2 u=gl_FragCoord.xy/r;vec2 p=(gl_FragCoord.xy-.5*r)/min(r.x,r.y);'+
        'vec2 q=p*1.15+vec2(t*.05,-t*.03);float w=n(q*1.3)+.5*n(q*2.4+t*.06);'+
        'float s=sin((p.x*.9+p.y*1.7)*2.6+w*4.2+t*.16);float fold=pow(.5+.5*s,2.4);'+
        'float edge=pow(.5+.5*sin((p.x*.9+p.y*1.7)*2.6+w*4.2+t*.16+.55),14.);'+
        'float lit=smoothstep(-.1,1.15,u.y*.8+u.x*.35);'+
        'vec3 k=mix(a,b,.16+.3*lit+fold*(.25+.55*lit));k=mix(k,d,edge*lit*.85);k*=.65+.35*lit;'+
        'k+=(h(gl_FragCoord.xy+fract(t))-.5)*.035;gl_FragColor=vec4(k,1.);}';
        function sh(y,s){var o=g.createShader(y);g.shaderSource(o,s);g.compileShader(o);return o}
        var p=g.createProgram();g.attachShader(p,sh(g.VERTEX_SHADER,'attribute vec2 v;void main(){gl_Position=vec4(v,0.,1.);}'));g.attachShader(p,sh(g.FRAGMENT_SHADER,f));g.linkProgram(p);
        if(!g.getProgramParameter(p,g.LINK_STATUS))return;g.useProgram(p);
        g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);
        var v=g.getAttribLocation(p,'v');g.enableVertexAttribArray(v);g.vertexAttribPointer(v,2,g.FLOAT,false,0,0);
        function un(k){return g.getUniformLocation(p,k)}
        c.dataset.colors.split(',').forEach(function(x,i){var z=parseInt(x.slice(1),16);g.uniform3f(un('abd'[i]),(z>>16)/255,(z>>8&255)/255,(z&255)/255)});
        var id=0,last=0,time=+c.dataset.seed,ur=un('r'),ut=un('t');
        function draw(){g.uniform2f(ur,c.width,c.height);g.uniform1f(ut,time);g.drawArrays(g.TRIANGLES,0,3)}
        function size(){var s=Math.min(devicePixelRatio||1,1.5);c.width=Math.max(1,innerWidth*s);c.height=Math.max(1,innerHeight*s);g.viewport(0,0,c.width,c.height);draw()}
        function tick(now){id=requestAnimationFrame(tick);if(now-last<32)return;time+=Math.min(now-last,100)/1000;last=now;draw()}
        function run(){cancelAnimationFrame(id);if(!still.matches&&!document.hidden)id=requestAnimationFrame(tick)}
        addEventListener('resize',size);document.addEventListener('visibilitychange',run);still.addEventListener&&still.addEventListener('change',run);
        size();c.classList.add('on');run();
      })();
    JS

    module_function

    def html(site)
      name = ERB::Util.html_escape(site.name)
      shade, body, light = colors = PALETTES[site.id.to_i % PALETTES.size]
      logo = site.logo_item&.url
      <<~HTML
        <!doctype html>
        <html lang="en" data-convert-starter>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
          <meta name="robots" content="noindex">
          <meta name="theme-color" content="#{shade}">
          <title>#{name} · Coming soon</title>
          <style>
            *{box-sizing:border-box}
            html{min-height:100%;background:radial-gradient(120% 90% at 85% 0%,#{light}66,transparent 55%),radial-gradient(130% 120% at 60% 10%,#{body},transparent 70%),#{shade}}
            body{margin:0;min-height:100vh;min-height:100svh;display:flex;flex-direction:column;justify-content:space-between;gap:48px;padding:clamp(24px,4vw,56px);color:#fff;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
            canvas{position:fixed;inset:0;width:100%;height:100%;z-index:-2;opacity:0;transition:opacity 1.2s ease}
            canvas.on{opacity:1}
            body::before{content:"";position:fixed;inset:0;z-index:-1;background:linear-gradient(to top,#{shade}e6,#{shade}99 32%,transparent 72%)}
            .logo{display:block;max-width:180px;max-height:52px;object-fit:contain;object-position:left center}
            main{margin-top:auto;padding-bottom:clamp(48px,6vh,64px)}
            h1{margin:0 0 0 -.045em;max-width:100%;font-size:min(calc(var(--fit)*1vw),max(48px,calc(var(--cap)*1vw)),200px);line-height:.94;letter-spacing:-.045em;font-weight:640;overflow-wrap:anywhere;text-wrap:balance}
            p{margin:clamp(20px,2.4vw,32px) 0 0;max-width:34ch;font-size:clamp(18px,1.7vw,24px);line-height:1.4;color:rgba(255,255,255,.84);text-wrap:pretty}
            @media (prefers-reduced-motion:no-preference){
              h1,p{animation:rise 1.1s cubic-bezier(.16,1,.3,1) both}p{animation-delay:.12s}
              @keyframes rise{from{opacity:0;transform:translateY(28px)}}
            }
          </style>
        </head>
        <body>
          <canvas aria-hidden="true" data-colors="#{colors.join(',')}" data-seed="#{(site.id.to_i * 37) % 200}"></canvas>
          #{%(<img class="logo" src="#{ERB::Util.html_escape(logo)}" alt="">) if logo.present?}
          <main>
            <h1 style="#{type_scale(site.name)}">#{name}</h1>
            <p>Our new website is coming soon.</p>
          </main>
          <script>#{SCRIPT}</script>
        </body>
        </html>
      HTML
    end

    # Keeps the longest word on one line, and steps long names down so they stay a few lines tall.
    def type_scale(name)
      longest = name.to_s.split.map(&:length).max || 1
      cap = case name.to_s.length
      when 0..18 then 13
      when 19..36 then 9
      else 6
      end
      "--fit:#{(150.0 / longest).clamp(5, 26).round(1)};--cap:#{cap}"
    end
  end
end
