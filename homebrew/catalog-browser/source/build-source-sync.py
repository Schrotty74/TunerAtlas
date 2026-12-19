"""Add source synchronization to the shipped Catalog Browser Mod IPK."""
import io
from pathlib import Path
import subprocess
import sys
import tarfile


def patch(text, marker, replacement):
    if text.count(marker) != 1:
        raise ValueError(f'Unexpected base IPK near {marker[:100]!r}')
    return text.replace(marker, replacement, 1)


def patch_frontend(text):
    text = patch(text, '  <head>\n', '  <head>\n    <script src="catalog-sync-frontend.js"></script>\n')
    text = patch(
        text,
        'this.extraRepositories.remove(e.model),this.saveRepositories()',
        'window.confirm("Remove this source? TunerAtlas will also remove it on the next sync.")&&'
        '(this.extraRepositories.remove(e.model),this.saveRepositories(),'
        'window.tunerAtlasCatalogSync.change("remove",e.model.get("url")))',
    )
    text = patch(
        text,
        'this.$.repoAddDialog.hide(),this.saveRepositories()',
        'this.$.repoAddDialog.hide(),this.saveRepositories(),window.tunerAtlasCatalogSync.change("add",i)',
    )
    text = patch(
        text,
        'n.push(this.extraRepositories.models[i])',
        'n.push({url:this.extraRepositories.models[i].get("url")})',
    )
    text = patch(
        text,
        'this.set("extraRepositories",new s(t.repositories)),this.$.enableDefault',
        'this.set("extraRepositories",new s(t.repositories)),'
        'this.atlasSourcesChanged=function(){'
        'this.set("extraRepositories",new s(T.getConfig().repositories))}.bind(this),'
        'window.addEventListener("tunerAtlasSourcesChanged",this.atlasSourcesChanged),this.$.enableDefault',
    )
    text = patch(
        text,
        'repoClicked:function(t,e)',
        'destroy:function(){window.removeEventListener("tunerAtlasSourcesChanged",this.atlasSourcesChanged);'
        'this.inherited(arguments)},repoClicked:function(t,e)',
    )
    return patch(
        text,
        'this.$.autostart.send({})},destroy:function(){this._generation++',
        'this.$.autostart.send({}),this.atlasCatalogRefresh=this.refresh.bind(this),'
        'window.addEventListener("tunerAtlasSourcesChanged",this.atlasCatalogRefresh)},destroy:function(){'
        'window.removeEventListener("tunerAtlasSourcesChanged",this.atlasCatalogRefresh);this._generation++',
    )


def member(package, name):
    return subprocess.check_output(['ar', '-p', str(package), name])


def tar_member(archive, name, content, reference):
    entry = tarfile.TarInfo(name)
    entry.mode = 0o644
    entry.uid = reference.uid
    entry.gid = reference.gid
    entry.uname = reference.uname
    entry.gname = reference.gname
    entry.mtime = reference.mtime
    entry.size = len(content)
    archive.addfile(entry, io.BytesIO(content))


def make_data(base):
    app = 'usr/palm/applications/org.webosbrew.hbchannel/index.html'
    service = 'usr/palm/services/org.webosbrew.hbchannel.service/service.js'
    patches = {
        app: (patch_frontend, 'catalog-sync-frontend.js'),
        service: (lambda text: patch(text, 'a.register("getConfiguration",',
                   'require("./catalog-sync-service.js")(a,oa),a.register("getConfiguration",'),
                  'catalog-sync-service.js'),
    }
    folder = Path(__file__).resolve().parent
    result = io.BytesIO()
    seen = set()
    with tarfile.open(fileobj=io.BytesIO(member(base, 'data.tar.gz')), mode='r:gz') as old, \
         tarfile.open(fileobj=result, mode='w:gz', format=tarfile.PAX_FORMAT) as new:
        for entry in old:
            data = old.extractfile(entry) if entry.isfile() else None
            name = entry.name.removeprefix('./')
            if name in patches and data is not None:
                transform, script = patches[name]
                modified = transform(data.read().decode()).encode()
                entry.size = len(modified)
                data = io.BytesIO(modified)
                tar_member(new, str(Path(entry.name).with_name(script)), (folder / script).read_bytes(), entry)
                seen.add(name)
            new.addfile(entry, data)
    if seen != set(patches):
        raise ValueError('The base IPK does not contain both expected files.')
    return result.getvalue()


def build(base, output):
    data = make_data(base)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open('wb') as package:
        package.write(b'!<arch>\n')
        for name, content in [('debian-binary', member(base, 'debian-binary')),
                              ('control.tar.gz', member(base, 'control.tar.gz')), ('data.tar.gz', data)]:
            header = f"{name:<16}{0:<12}{0:<6}{0:<6}{'100644':<8}{len(content):<10}`\n"
            package.write(header.encode('ascii'))
            package.write(content)
            if len(content) % 2:
                package.write(b'\n')


if __name__ == '__main__':
    build(Path(sys.argv[1]), Path(sys.argv[2]))
