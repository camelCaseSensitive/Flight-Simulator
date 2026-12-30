// Replacting sketchFlatEarth2.js momentarily 
/*
 * SPHERICAL FLIGHT SIMULATOR — a drop-in replacement for the original sketch.js.
 * Keep the original p5.js HTML and all OBJ, image and font assets beside it.
 *
 * World convention: +Z is local up at spawn; +Y is north/initial forward.
 * Earth is centered at (0,0,0), in the same model units as the airplane.
 * A level flight path follows a great circle; zero pitch does not gain altitude.
 *
 * Change EARTH.radius below to resize the world. Circumference = 2 * PI * radius.
 * Earth texture: equirectangular (2:1), north at top; longitude can be adjusted.
 */
// Blender export settigs: Scale 50 - y-forward, z-up
function preload(){
    planeShell = loadModel('planeShell.obj')
    planeShellTexture = loadImage("planeShellTexture.jpg")

    planeProp = loadModel('planeProp.obj')
    planePropTexture = loadImage("planePropTexture.jpg")
    planePropCone = loadModel('planePropCone.obj')

    planeLeftTire = loadModel('planeLeftTire.obj')
    planeGear = loadModel('planeGear.obj')

    planeHubcaps = loadModel('planeHubcaps.obj')

    planeFrontTire = loadModel('planeFrontTire.obj')
    planeFrontHubcap = loadModel('planeFrontHubcap.obj')

    planeAileron = loadModel('planeAileron.obj')
    planeFlap = loadModel('planeFlap.obj')
    planeElevator = loadModel('planeElevator.obj')
    planeRudder = loadModel('planeRudder.obj')

    planeDash = loadModel("planeDashboard.obj")
    planeDashTexture = loadImage("planeDashboardTexture.png")

    planeInstruments = loadModel("planeInstruments.obj")

    planeYoke = loadModel("planeYoke.obj")
    planeYokeButton = loadModel("planeYokeButton.obj")
    planeYokeTexture = loadImage("yoke.png")

    planeYokeButtonBase = loadModel("planeYokeButtonBase.obj")

    planeDashButtons = loadModel("planeDashButtons.obj")

    planeDashCover = loadModel("planeDashCover.obj")

    planeInterior = loadModel("planeInterior.obj")
    planeInteriorTexture = loadImage("planeInteriorTexture.jpg")

    planeWhiteButtons = loadModel("planeWhiteButtons.obj")

    planeRedButtons = loadModel("planeRedButtons.obj")

    planePump = loadModel("planePump.obj")
    planeThrottle = loadModel("planeThrottle.obj")
    planePumpTexture = loadImage("carb_texture.jpg")
    planeMixtureTexture = loadImage("mixture_texture.jpg")
    planeMixture = loadModel("planeMixture.obj")

    earthTexture = loadImage('earth.jpg')
    // earthTexture = loadImage('earth_at_night.jpg')
    // earthNightTexture = loadImage('earth_at_night.jpg')

    // basic = loadShader("basic.vert", "basic.frag");
    // elev = loadImage("Heightmap.png");
    // usa = loadImage("usHeight.png")

    cuteFont = loadFont("LovelyCute-Ead1r.ttf")
    inconsolata = loadFont("Inconsolata.otf")

    cloud = loadModel("cloud.obj")
}


const EARTH = {
    radius: 1500000,          // <<< CHANGE THE PLANET SIZE HERE
    startAltitude: 90000,
    startLatitude: 0,         // degrees
    startLongitude: 0,        // degrees
    textureLongitudeOffset: 0, // degrees: adjust if your map needs rotating
    longitudeSegments: 320,
    latitudeSegments: 160
};

const FLIGHT = {
    tickRate: 60,
    startSpeed: 100,
    cruiseSpeed: 25,
    maxSpeed: 200,
    bannerSpacing: 145,
    bannerHeight: 200,
    maxBannerCharacters: 100,
    crashSeconds: 6
};

let clouds = [], earthMesh, chemTrail = [], banner = [];
let bannerMessage = "BIRDS AREN'T REAL";
let bannerInput, bannerStatus, bannerEditing = false;
let simAccumulator = 0, propTh = 0, v = FLIGHT.startSpeed;
let p = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0,
    ailerons: 0, flaps: 0, elevators: 0, rudder: 0,
    R: identity(), H: [0,0,0] };
let keysPressed = new Set();
let cameraMode = "FOLLOW", cameraFirstPerson = false;
let camTh = 0, camPhi = -0.5, cameraPanned = false, cameraTilt = false;
let followCamPos = null, camFixedPosition = null, currentEye = null;
let crash = null, particles = [], shockwaves = [];
let night = false;
let latitude = 0, longitude = 0;

// Small vector/matrix helpers: p.R stores aircraft right, forward and up
// as its columns, matching the original math.rotationMatrix convention.
function identity() { return [[1,0,0],[0,1,0],[0,0,1]]; }
function add(a,b) { return a.map((x,i)=>x+b[i]); }
function sub(a,b) { return a.map((x,i)=>x-b[i]); }
function mul(a,s) { return a.map(x=>x*s); }
function dot(a,b) { return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; }
function cross(a,b) { return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }
function vecMag(a) { return Math.hypot(...a); }
function unit(a, fallback=[0,0,1]) { let n=vecMag(a); return n>1e-10 ? mul(a,1/n) : fallback.slice(); }
function mix(a,b,t) { return a.map((x,i)=>x+(b[i]-x)*t); }
function clamp(x,lo,hi) { return Math.max(lo,Math.min(hi,x)); }
function matrixVector(m,a) { return m.map(row=>dot(row,a)); }
function matrixMultiply(a,b) { return a.map(row=>[0,1,2].map(j=>row[0]*b[0][j]+row[1]*b[1][j]+row[2]*b[2][j])); }
function basis(right, forward, up) { return [0,1,2].map(i=>[right[i],forward[i],up[i]]); }
function rotation(angle, axis) {
    const [x,y,z]=unit(axis), c=Math.cos(angle), s=Math.sin(angle), t=1-c;
    return [[t*x*x+c,t*x*y-s*z,t*x*z+s*y],
            [t*x*y+s*z,t*y*y+c,t*y*z-s*x],
            [t*x*z-s*y,t*y*z+s*x,t*z*z+c]];
}
function orthonormalize(m) {
    const f=unit(matrixVector(m,[0,1,0]),[0,1,0]);
    const r=unit(cross(f,matrixVector(m,[0,0,1])),[1,0,0]);
    return basis(r,f,unit(cross(r,f)));
}
function position() { return [p.x,p.y,p.z]; }
function setPosition(a) { [p.x,p.y,p.z]=a; }
function aircraftPoint(local) { return add(position(),matrixVector(p.R,local)); }
function applyOrientation(m) {
    applyMatrix(m[0][0],m[1][0],m[2][0],0,
                m[0][1],m[1][1],m[2][1],0,
                m[0][2],m[1][2],m[2][2],0,
                0,0,0,1);
}
function translateV(a) { translate(a[0],a[1],a[2]); }
function radiansLocal(n) { return n*Math.PI/180; }
function radialAt(lat,lon) { return [Math.cos(lat)*Math.sin(lon),Math.sin(lat),Math.cos(lat)*Math.cos(lon)]; }

function setup() {
    createCanvas(windowWidth,windowHeight,WEBGL);
    textFont(inconsolata);
    earthMesh=buildEarthMesh();
    buildClouds();
    resetFlight();
    createBannerControls();
    updateCamera();
}

function resetFlight() {
    const lat=radiansLocal(EARTH.startLatitude), lon=radiansLocal(EARTH.startLongitude);
    const up=radialAt(lat,lon);
    const east=[Math.cos(lon),0,-Math.sin(lon)];
    const north=unit(cross(up,east),[0,1,0]);
    setPosition(mul(up,EARTH.radius+EARTH.startAltitude));
    p.R=basis(east,north,up);
    p.rx=p.ry=p.rz=p.rudder=p.ailerons=p.elevators=p.flaps=0;
    p.H=[0,0,0];
    v=FLIGHT.startSpeed;
    camTh=0; camPhi=-0.5; cameraPanned=false; cameraTilt=false;
    cameraMode="FOLLOW"; cameraFirstPerson=false; followCamPos=null;
    camFixedPosition=null; currentEye=null;
    crash=null; particles=[]; shockwaves=[]; chemTrail=[]; banner=[];
    keysPressed.clear();
    updateGeography();
}

function createBannerControls() {
    const panel=document.createElement("div");
    Object.assign(panel.style,{position:"fixed",left:"12px",bottom:"12px",zIndex:"10",
        color:"#fff",background:"rgba(13,24,36,.76)",padding:"9px 12px",borderRadius:"6px",
        font:"13px monospace",maxWidth:"calc(100vw - 24px)",boxSizing:"border-box"});
    const label=document.createElement("label");
    label.textContent="BANNER ";
    bannerInput=document.createElement("input");
    bannerInput.type="text"; bannerInput.value=bannerMessage;
    bannerInput.maxLength=FLIGHT.maxBannerCharacters;
    bannerInput.setAttribute("aria-label","Banner message");
    Object.assign(bannerInput.style,{width:"min(240px, 48vw)",background:"#fff",color:"#20252b",
        border:"none",borderRadius:"3px",padding:"5px",font:"inherit"});
    const button=document.createElement("button");
    button.textContent="SET";
    Object.assign(button.style,{marginLeft:"5px",padding:"5px 8px",cursor:"pointer",font:"inherit"});
    const apply=()=>{
        bannerMessage=bannerInput.value.slice(0,FLIGHT.maxBannerCharacters);
        bannerInput.blur();
        button.blur();
    };
    bannerInput.addEventListener("focus",()=>{bannerEditing=true;keysPressed.clear();});
    bannerInput.addEventListener("blur",()=>{bannerEditing=false;keysPressed.clear();});
    bannerInput.addEventListener("keydown",e=>{
        e.stopPropagation();
        if(e.key==="Enter"){e.preventDefault();apply();}
        if(e.key==="Escape"){bannerInput.value=bannerMessage;bannerInput.blur();}
    });
    bannerInput.addEventListener("keyup",e=>e.stopPropagation());
    button.addEventListener("click",apply);
    label.appendChild(bannerInput); panel.append(label,button);
    bannerStatus=document.createElement("div");
    Object.assign(bannerStatus.style,{marginTop:"6px",fontSize:"11px",color:"#e0edf8"});
    panel.appendChild(bannerStatus); document.body.appendChild(panel);
    window.addEventListener("blur",()=>keysPressed.clear());
}

function draw() {
    // Fixed 60 Hz physics: the original per-frame input and speeds retain their feel.
    let dt=clamp((typeof deltaTime==="number" ? deltaTime : 1000/60)/1000,0,0.1);
    simAccumulator+=dt;
    const step=1/FLIGHT.tickRate;
    while(simAccumulator>=step) {
        if(crash) {
            updateExplosion(step);
            crash.age+=step;
            if(crash.age>=FLIGHT.crashSeconds) resetFlight();
        } else {
            readFlightControls();
            updatePlane();
            if(!crash) updateAircraftTrails();
        }
        propTh=(propTh+0.7)%(2*Math.PI);
        simAccumulator-=step;
    }
    background(night ? 0 : color(151,203,242));
    updateCamera();

    // Pure textured Earth, so the texture remains legible around the night side.
    noStroke();
    noLights();
    push();
        scale(EARTH.radius);
        textureMode(NORMAL);
        texture(earthTexture);
        model(earthMesh);
    pop();

    ambientLight(155);
    directionalLight(135,135,135,-0.35,0.5,-0.7);
    drawClouds();
    if(!crash) {
        push();
            translateV(position());
            applyOrientation(p.R);
            drawPlane();
        pop();
        drawAircraftTrails();
        drawBanner();
    } else {
        drawExplosion();
    }
    if(bannerStatus) {
        bannerStatus.textContent=crash ? "IMPACT — Space to restart" :
            "Altitude: "+Math.round(vecMag(position())-EARTH.radius).toLocaleString()+
            "  |  1–6 cameras  |  B edit banner";
    }
}

// A cached, UV-mapped sphere. U=0 west seam, V=0 north pole.
// Mesh normals face outwards. 320×160 is below the 16-bit index limit.
function buildEarthMesh() {
    const nx=EARTH.longitudeSegments, ny=EARTH.latitudeSegments;
    const geom=new p5.Geometry(nx,ny);
    geom.gid="flightEarth:"+nx+":"+ny+":"+EARTH.textureLongitudeOffset;
    const offset=radiansLocal(EARTH.textureLongitudeOffset);
    for(let j=0;j<=ny;j++) {
        const v=j/ny, lat=Math.PI/2-v*Math.PI;
        for(let i=0;i<=nx;i++) {
            const u=i/nx, lon=(u-0.5)*2*Math.PI+offset;
            const a=radialAt(lat,lon);
            geom.vertices.push(createVector(...a));
            geom.vertexNormals.push(createVector(...a));
            geom.uvs.push(u,v);
        }
    }
    for(let j=0;j<ny;j++) for(let i=0;i<nx;i++) {
        const a=j*(nx+1)+i, b=a+nx+1;
        if(j>0) geom.faces.push([a,b,a+1]);
        if(j<ny-1) geom.faces.push([a+1,b,b+1]);
    }
    return geom;
}

function readFlightControls() {
    const canMouse=!bannerEditing&&!mouseIsPressed;
    const mx=canMouse?(mouseX-width/2)/1000:0;
    const my=canMouse?(mouseY-height/2)/1000:0;
    p.ailerons=mx; p.elevators=my;
    if(canMouse) {
        if(mouseY<height/2 && v<FLIGHT.maxSpeed)
            v=Math.min(FLIGHT.maxSpeed,v-(mouseY-height/2)/100);
        else v=FLIGHT.cruiseSpeed+(v-FLIGHT.cruiseSpeed)*0.9995;
    }
    p.rx=Math.min(my*my,0.075)*Math.sign(my);
    p.ry=-Math.min(mx*mx,0.1)*Math.sign(mx);
    if(keysPressed.has(87)){p.rx=-0.01;p.elevators=-0.1;}
    if(keysPressed.has(83)){p.rx= 0.01;p.elevators= 0.1;}
    if(keysPressed.has(65)){p.ry= 0.01;p.ailerons=-0.1;}
    if(keysPressed.has(68)){p.ry=-0.01;p.ailerons= 0.1;}
    if(keysPressed.has(90))p.rudder-=0.005;
    if(keysPressed.has(88))p.rudder+=0.005;
    p.rudder*=0.95;
    p.rz=Math.min(p.rudder*p.rudder,0.015)*Math.sign(p.rudder);
    if(keysPressed.has(69)){camTh+=0.01;cameraPanned=true;}
    if(keysPressed.has(81)){camTh-=0.01;cameraPanned=true;}
    if(keysPressed.has(82)){camPhi+=0.01;cameraTilt=true;}
    if(keysPressed.has(70)){camPhi-=0.01;cameraTilt=true;}
    camTh=Math.atan2(Math.sin(camTh),Math.cos(camTh));
    camPhi=clamp(camPhi,-Math.PI/2+0.005,Math.PI/2-0.005);
    if(!cameraPanned)camTh*=0.95;
    if(!cameraTilt)camPhi*=0.95;
}

// Original local-axis roll/pitch/yaw plus spherical parallel transport.
// The forward vector is split into a tangent and radial (climb) component.
// Rotate the plane AND its position around the center by the tangent distance.
// This preserves its pitch and roll relative to the local horizon.
function updatePlane() {
    p.R=matrixMultiply(p.R,rotation(p.ry,[0,1,0]));
    p.R=matrixMultiply(p.R,rotation(p.rx,[1,0,0]));
    p.R=matrixMultiply(p.R,rotation(p.rz,[0,0,1]));
    const old=position(), oldRadius=vecMag(old), up=unit(old);
    const velocity=matrixVector(p.R,[0,v,0]);
    const climb=dot(velocity,up);
    const tangent=sub(velocity,mul(up,climb));
    const distance=vecMag(tangent), newRadius=oldRadius+climb;
    let transport=identity();
    if(distance>1e-8) {
        const axis=unit(cross(up,tangent));
        const angle=distance/Math.max(1,(oldRadius+newRadius)/2);
        transport=rotation(angle,axis);
    }
    const newUp=matrixVector(transport,up);
    setPosition(mul(newUp,newRadius));
    p.R=orthonormalize(matrixMultiply(transport,p.R));
    p.H=sub(position(),old);
    updateGeography();

    // Sample nose, tail, wing tips, fuselage and three landing wheels.
    // Dimensions follow the existing Blender model's 50x export scale.
    let contact=aircraftContact();
    if(contact) startCrash(contact,velocity);
}
function updateGeography() {
    const n=unit(position());
    latitude=Math.asin(clamp(n[1],-1,1))*180/Math.PI;
    longitude=Math.atan2(n[0],n[2])*180/Math.PI;
}
const COLLISION_POINTS=[
    [0,0,0],[0,480,0],[0,-970,0],[1000,-100,185],[-1000,-100,185],
    [0,0,-180],[-365,-150,-290],[365,-150,-290],[0,270,-290],
    [0,-900,220],[0,350,180]
];
function aircraftContact() {
    let hit=null, closest=Infinity;
    for(const local of COLLISION_POINTS) {
        const world=aircraftPoint(local), r=vecMag(world);
        if(r<closest){closest=r;hit=world;}
    }
    return closest<=EARTH.radius ? mul(unit(hit),EARTH.radius) : null;
}

function updateCamera() {
    const pos=position(), radial=unit(pos);
    let eye,target,down;
    if(crash) {
        eye=crash.eye; target=add(crash.pos,mul(crash.normal,250)); down=mul(crash.normal,-1);
    } else if(cameraMode==="FIXED" && camFixedPosition) {
        eye=camFixedPosition; target=pos; down=mul(radial,-1);
    } else if(cameraMode==="COCKPIT") {
        eye=aircraftPoint([0,-60,130]);
        const look=mouseIsPressed&&!bannerEditing ?
            [mouseX-width/2,500,mouseY-height/2] : [0,500,50];
        target=aircraftPoint(look);
        down=matrixVector(p.R,[0,0,-1]);
    } else {
        const offset=matrixVector(p.R,[-3000*Math.sin(camTh)*Math.cos(camPhi),
            -3000*Math.cos(camTh)*Math.cos(camPhi),3000*Math.sin(camPhi)]);
        const desired=add(offset,mul(radial,1000));
        if(!followCamPos)followCamPos=desired;
        followCamPos=mix(followCamPos,desired,0.2);
        if(cameraMode==="TRUE") {
            eye=add(pos,offset);down=matrixVector(p.R,[0,0,-1]);
        } else {
            eye=add(pos,followCamPos);
            down=cameraMode==="LOOSE"?matrixVector(p.R,[0,0,-1]):mul(radial,-1);
        }
        target=pos;
    }
    // Keep external cameras above the surface; avoid lookAt singularities.
    if(cameraMode!=="COCKPIT"||crash) {
        if(vecMag(eye)<EARTH.radius+30)eye=mul(unit(eye),EARTH.radius+30);
    }
    const forward=unit(sub(target,eye),[0,1,0]);
    if(Math.abs(dot(forward,unit(down)))>0.999)down=matrixVector(p.R,[1,0,0]);
    if(Math.abs(dot(forward,unit(down)))>0.999)down=unit(cross(forward,[0,1,0]),[1,0,0]);
    currentEye=eye;
    cameraFirstPerson=cameraMode==="COCKPIT"&&!crash;
    const far=Math.max(500000,vecMag(eye)+EARTH.radius+100000);
    perspective(cameraFirstPerson?Math.PI/1.9:Math.PI/3,width/Math.max(height,1),10,far);
    camera(...eye,...target,...down);
}

function keyPressed(event) {
    if(bannerEditing || (event&&event.target&&["INPUT","TEXTAREA","BUTTON"].includes(event.target.tagName)))return;
    if(keyCode===66 && bannerInput){bannerInput.focus();bannerInput.select();return false;}
    if(keyCode===32 && crash){resetFlight();return false;}
    keysPressed.add(keyCode);
    switch(keyCode) {
        case 49: cameraMode="FOLLOW";cameraPanned=false;break;
        case 50: cameraMode="FOLLOW";cameraTilt=false;break;
        case 51:
            if(cameraMode!=="FIXED"&&currentEye)camFixedPosition=currentEye.slice();
            cameraMode="FIXED";break;
        case 52: cameraMode="COCKPIT";break;
        case 53: cameraMode="TRUE";break;
        case 54: cameraMode="LOOSE";break;
    }
}
function keyReleased(){keysPressed.delete(keyCode);}
function windowResized(){resizeCanvas(windowWidth,windowHeight);}

// Clouds are now positioned above the spherical world, not on a flat plane.
function buildClouds() {
    clouds=[];
    const start=radialAt(radiansLocal(EARTH.startLatitude),radiansLocal(EARTH.startLongitude));
    const east=unit(cross([0,1,0],start),[1,0,0]);
    const north=unit(cross(start,east),[0,1,0]);
    for(let i=0;i<100;i++) {
        let up=i<30 ? unit(add(start,add(mul(east,random(-0.5,0.5)),mul(north,random(-0.5,0.5))))) :
            radialAt(Math.asin(random(-1,1)),random(-Math.PI,Math.PI));
        clouds.push({up,alt:random(10000,85000),size:random(4,9),angle:random(0,Math.PI*2)});
    }
}
function drawClouds() {
    const planeUp=unit(position());
    for(const c of clouds) {
        if(dot(planeUp,c.up)<0.5)continue;
        const right=unit(cross([0,1,0],c.up),[1,0,0]);
        const forward=unit(cross(c.up,right),[0,1,0]);
        push();
            translateV(mul(c.up,EARTH.radius+c.alt));
            applyOrientation(basis(right,forward,c.up));
            rotateZ(c.angle);scale(c.size);fill(255);model(cloud);
        pop();
    }
}

// Keep your original wingtip trails. Banner history is sampled by distance,
// which keeps its letters spaced correctly even when the airplane slows down.
function updateAircraftTrails() {
    chemTrail.push(aircraftPoint([1000,-100,200]),aircraftPoint([-1000,-100,200]));
    if(chemTrail.length>100)chemTrail.splice(0,2);
    const point={pos:aircraftPoint([0,-1000,0]),up:matrixVector(p.R,[0,0,1]),R:p.R};
    const previous=banner[banner.length-1];
    point.distance=previous?previous.distance+vecMag(sub(point.pos,previous.pos)):0;
    banner.push(point);
    const keep=(FLIGHT.maxBannerCharacters+3)*FLIGHT.bannerSpacing;
    while(banner.length>2 && point.distance-banner[1].distance>keep)banner.shift();
    // Prevent unbounded history if a user chooses very small speeds.
    if(banner.length>6000)banner.splice(0,banner.length-6000);
}
function drawAircraftTrails() {
    for(let i=0;i<chemTrail.length;i++) {
        const t=i/chemTrail.length;
        push();translateV(chemTrail[i]);fill(255,255,255,255*t);
        sphere(10+10*t,6,4);pop();
    }
}
function bannerSample(back) {
    if(!banner.length)return null;
    const d=banner[banner.length-1].distance-back;
    if(d<banner[0].distance)return null;
    let lo=0,hi=banner.length-1;
    while(hi-lo>1){const m=(lo+hi)>>1;if(banner[m].distance<=d)lo=m;else hi=m;}
    const a=banner[lo],b=banner[hi];
    const t=a===b?0:clamp((d-a.distance)/Math.max(1e-8,b.distance-a.distance),0,1);
    const pos=mix(a.pos,b.pos,t), up=unit(mix(a.up,b.up,t));
    const forward=unit(sub(b.pos,a.pos),matrixVector(a.R,[0,1,0]));
    const right=unit(cross(forward,up),matrixVector(a.R,[1,0,0]));
    return {pos,up:unit(cross(right,forward),up),forward,right};
}
function drawBanner() {
    if(!bannerMessage.length)return;
    const length=bannerMessage.length*FLIGHT.bannerSpacing;
    const available=banner.length>1?banner[banner.length-1].distance-banner[0].distance:0;
    const end=Math.min(length,available);
    if(end<1)return;
    const segments=Math.ceil(end/(FLIGHT.bannerSpacing/3));
    const h=FLIGHT.bannerHeight/2;
    push();
        noLights(); noStroke();fill(251,249,241);
        beginShape(TRIANGLE_STRIP);
        for(let i=0;i<=segments;i++){
            const s=bannerSample(end*i/segments);
            if(!s)continue;
            vertex(...add(s.pos,mul(s.up,h)));
            vertex(...add(s.pos,mul(s.up,-h)));
        }
        endShape();
        textFont(inconsolata);textAlign(CENTER,CENTER);
        textSize(FLIGHT.bannerHeight*0.72);
        fill(10);
        for(let i=0;i<bannerMessage.length;i++) {
            const s=bannerSample((i+0.5)*FLIGHT.bannerSpacing);
            if(!s)break;
            push();
                translateV(add(s.pos,mul(s.right,3)));
                applyOrientation(basis(s.right,s.forward,s.up));
                rotateY(Math.PI/2);rotateZ(-Math.PI/2);
                text(bannerMessage[i],0,0);
            pop();
            push();
                translateV(sub(s.pos,mul(s.right,3)));
                applyOrientation(basis(s.right,s.forward,s.up));
                rotateY(-Math.PI/2);rotateZ(Math.PI/2);
                text(bannerMessage[bannerMessage.length-1-i],0,0);
            pop();
        }
    pop();
}

// Layered surface explosion: flame, smoke, sparks and a ground-hugging shockwave.
// Radial gravity acts toward the center of the planet.
function startCrash(contact,velocity) {
    const normal=unit(contact);
    let forward=unit(sub(velocity,mul(normal,dot(velocity,normal))),matrixVector(p.R,[1,0,0]));
    if(Math.abs(dot(forward,normal))>0.99)forward=unit(cross(normal,[1,0,0]),[0,1,0]);
    const side=unit(cross(forward,normal));
    crash={age:0,pos:contact.slice(),normal,
        eye:add(contact,add(mul(normal,1800),add(mul(forward,-3600),mul(side,1100))))};
    const center=add(contact,mul(normal,160));
    particles=[];
    for(let i=0;i<70;i++)particles.push(makeParticle("fire",center,normal));
    for(let i=0;i<50;i++)particles.push(makeParticle("smoke",center,normal));
    for(let i=0;i<100;i++)particles.push(makeParticle("spark",center,normal));
    shockwaves=[{age:0,life:1.2,radius:0,center:contact.slice(),normal},
                {age:-0.12,life:0.9,radius:0,center:contact.slice(),normal}];
}
function makeParticle(type,center,normal) {
    const direction=radialAt(Math.asin(random(-1,1)),random(-Math.PI,Math.PI));
    const outward=unit(add(direction,mul(normal,type==="smoke"?1.7:0.65)));
    const speed=type==="spark"?random(1400,4200):type==="fire"?random(350,1800):random(120,680);
    const life=type==="spark"?random(0.5,1.8):type==="fire"?random(0.4,1.2):random(2.2,4.7);
    const size=type==="spark"?random(6,17):type==="fire"?random(55,180):random(100,240);
    return {type,pos:add(center,mul(direction,random(0,100))),vel:mul(outward,speed),
        age:0,life,size,growth:type==="smoke"?random(100,220):type==="fire"?random(35,170):0};
}
function updateExplosion(dt) {
    for(let i=particles.length-1;i>=0;i--) {
        const q=particles[i];q.age+=dt;
        if(q.age>=q.life){particles.splice(i,1);continue;}
        const radial=unit(q.pos);
        const gravity=q.type==="spark"?-1800:q.type==="smoke"?140:80;
        q.vel=mul(add(q.vel,mul(radial,gravity*dt)),Math.exp(-(q.type==="spark"?0.65:1.6)*dt));
        q.pos=add(q.pos,mul(q.vel,dt));q.size+=q.growth*dt;
        const floor=EARTH.radius+(q.type==="spark"?3:Math.min(q.size*0.4,120));
        if(vecMag(q.pos)<floor) {
            const n=unit(q.pos);
            q.pos=mul(n,floor);
            const inward=dot(q.vel,n);
            if(inward<0)q.vel=sub(q.vel,mul(n,inward*(q.type==="spark"?1.35:1)));
        }
    }
    for(const s of shockwaves){s.age+=dt;if(s.age>0)s.radius=350+s.age*3900;}
}
function drawExplosion() {
    push();
    noLights();noStroke();
    const smoke=particles.filter(q=>q.type==="smoke").sort((a,b)=>vecMag(sub(b.pos,currentEye))-vecMag(sub(a.pos,currentEye)));
    blendMode(BLEND);
    for(const q of smoke) {
        const t=q.age/q.life, shade=25+Math.round(40*t);
        push();translateV(q.pos);fill(shade,shade,shade+4,145*Math.sin(Math.PI*t));sphere(q.size,8,6);pop();
    }
    blendMode(ADD);
    for(const q of particles) {
        if(q.type==="smoke")continue;
        const t=q.age/q.life, hot=1-t;
        push();translateV(q.pos);
        if(q.type==="fire") {
            fill(255,35+205*hot,5+125*hot,190*hot);
            sphere(q.size,8,6);
        } else {
            fill(255,110+145*hot,30+150*hot,230*hot);
            sphere(q.size,5,4);
        }
        pop();
    }
    for(const s of shockwaves)if(s.age>=0&&s.age<s.life)drawShockwave(s);
    blendMode(BLEND);
    pop();
}
function drawShockwave(s) {
    const t=s.age/s.life;
    const n=s.normal, r=unit(cross(n,[0,1,0]),[1,0,0]), f=unit(cross(n,r),[0,0,1]);
    const width=120+180*t;
    fill(255,150+90*(1-t),60,150*(1-t));
    beginShape(TRIANGLE_STRIP);
    for(let i=0;i<=64;i++) {
        const a=i/64*2*Math.PI;
        const direction=add(mul(r,Math.cos(a)),mul(f,Math.sin(a)));
        for(const d of [Math.max(0,s.radius-width/2),s.radius+width/2]){
            const angle=d/EARTH.radius;
            const point=mul(add(mul(n,Math.cos(angle)),mul(direction,Math.sin(angle))),EARTH.radius+35);
            vertex(...point);
        }
    }
    endShape();
}

function drawPlane(){

    texture(planeShellTexture)
    model(planeShell)

    push()
        translate(-14.8127 * 50, -3.82249 * 50, 3.74676 * 50)
        rotateZ(-8.5705 * PI / 180)
        rotateX(-p.ailerons*10) // Left Aileron rotation
        fill(255)
        model(planeAileron)
    pop()
    push()
        translate(14.8127 * 50, -3.82249 * 50, 3.74676 * 50)
        rotateZ(8.5705 * PI / 180)
        rotateX(p.ailerons*10) // Left Aileron rotation
        fill(255)
        scale(-1, 1, 1)
        model(planeAileron)
    pop()

    push()
        translate(-5.77041 * 50, -3.79955 * 50, 3.7425 * 50)
        rotateX(p.flaps) // Left Flap rotation
        fill(255)
        model(planeFlap)
    pop()
    push()
        translate(5.77041 * 50, -3.79955 * 50, 3.7425 * 50)
        rotateX(p.flaps) // Right Flap rotation
        fill(255)
        scale(-1, 1, 1)
        model(planeFlap)
    pop()

    push()
        translate(-5.77041 * 50, -16.1935 * 50, -0.206385 * 50)
                rotateX(-p.elevators*5) // Left Elevator rotation
        fill(255)
        model(planeElevator)
    pop()
    push()
        translate(5.77041 * 50, -16.1935 * 50, -0.206385 * 50)
                rotateX(-p.elevators*5) // Left Elevator rotation
        fill(255)
        scale(-1, 1, 1)
        model(planeElevator)
    pop()

    push()
        translate(0, -18.288 * 50, 3.20054 * 50)
        rotateX(21.9022 * PI/180)
        rotateZ(-p.rz * 30) // Plane rudder rotation
        model(planeRudder)
    pop()

    push()
        fill(200)
        translate(0, 0, -0.1)
        model(planeGear)
    pop()

    push()
        translate(0, 8.28285 * 50, 0.03311 * 50)
        rotateY(-propTh)
        fill(200)
        model(planePropCone)
        texture(planePropTexture)
        if(cameraFirstPerson) model(planeProp)
    pop()

    push()
        translate(-7.27285 * 50, -3.0058 * 50, -4.7323 * 50)
        fill(40)
        model(planeLeftTire)
        fill(200)
        model(planeHubcaps)
    pop()
    push()
        translate(7.27285 * 50, -3.0058 * 50, -4.7323 * 50)
        fill(40)
        model(planeLeftTire)
        fill(200)
        scale(-1, 1, 1)
        model(planeHubcaps)
    pop()

    push()
        translate(0.006033 * 50, 5.36802 * 50, -4.91657 * 50)
        fill(200)
        model(planeFrontHubcap)
        fill(40)
        model(planeFrontTire)
    pop()

    push()
        translate(0, 8.28285 * 50, 0.03311 * 50)
        rotateX(PI/2)
        let n = 230
        fill(n, n, n, 100)
        noStroke()
        if(!cameraFirstPerson)ellipse(0, 0, 550, 550, 50)
    pop()

    push()
        texture(planeDashTexture)
        scale(-1, 1, 1)
        model(planeDash)
        model(planeInstruments)
    pop()

    push()
        scale(-1, 1, 1)
        translate(-1.25652 * 50, 1.2269 * 50 + 15 - p.elevators * 30, 0.308418 * 50)
        rotateY(p.ailerons * 10)
        texture(planeYokeTexture)
        model(planeYoke)
    pop()
    push() // Yoke button red
        fill(255, 0, 0)
        scale(-1, 1, 1)
        translate(-1.25652 * 50, 1.2269 * 50 + 15 - p.elevators * 30, 0.308418 * 50)
        rotateY(p.ailerons * 10)
        model(planeYokeButton)
        fill(220)
        model(planeYokeButtonBase)
    pop()

    push()
        fill(10)
        scale(-1, 1, 1)
        model(planeDashButtons)

        fill(255)
        model(planeWhiteButtons)

        fill(255, 0, 0)
        model(planeRedButtons)

        texture(planePumpTexture)
        translate(0, 10, 0)
        model(planePump)
        model(planeThrottle)

        texture(planeMixtureTexture)
        model(planeMixture)
    pop()

    push()
        scale(-1, 1, 1)
        fill(40)
        model(planeDashCover)
    pop()

    push()
        scale(-1, 1, 1)
        texture(planeInteriorTexture)
        model(planeInterior)
    pop()
}
