package com.example.weaponmod;

import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.nbt.NBTTagCompound;
import net.minecraft.nbt.NBTTagList;
import net.minecraft.util.ActionResult;
import net.minecraft.util.DamageSource;
import net.minecraft.util.EnumActionResult;
import net.minecraft.util.EnumHand;
import net.minecraft.util.EnumParticleTypes;
import net.minecraft.util.SoundCategory;
import net.minecraft.util.math.AxisAlignedBB;
import net.minecraft.util.math.RayTraceResult;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.World;

import java.util.List;

public class GunItem extends Item
{
    private final float damage;
    private final int cooldown;
    private final double range;
    private final float knockback;
    private final int magazineSize;
    private final Item ammoItem;

    public GunItem(String name, float damage, int cooldown, double range, float knockback, int magazineSize, Item ammoItem)
    {
        this.damage = damage;
        this.cooldown = cooldown;
        this.range = range;
        this.knockback = knockback;
        this.magazineSize = magazineSize;
        this.ammoItem = ammoItem;
        setRegistryName(WeaponMod.MODID, name);
        setUnlocalizedName(WeaponMod.MODID + "." + name);
        setCreativeTab(net.minecraft.creativetab.CreativeTabs.COMBAT);
        setMaxStackSize(1);
        setMaxDamage(0);
    }

    // NBT helpers
    public static int getCurrentAmmo(ItemStack stack)
    {
        NBTTagCompound tag = stack.getTagCompound();
        return tag == null ? 0 : tag.getInteger("ammo");
    }

    public static void setCurrentAmmo(ItemStack stack, int v)
    {
        if (stack.getTagCompound() == null) stack.setTagCompound(new NBTTagCompound());
        stack.getTagCompound().setInteger("ammo", v);
    }

    public static NBTTagList getAttachments(ItemStack stack)
    {
        NBTTagCompound tag = stack.getTagCompound();
        if (tag == null || !tag.hasKey("attachments")) return new NBTTagList();
        return tag.getTagList("attachments", 8); // strings
    }

    public static void setAttachments(ItemStack stack, NBTTagList list)
    {
        if (stack.getTagCompound() == null) stack.setTagCompound(new NBTTagCompound());
        stack.getTagCompound().setTag("attachments", list);
    }

    public static String getAttachmentId(ItemStack stack, AttachmentItem.Slot slot)
    {
        NBTTagList list = getAttachments(stack);
        for (int i = 0; i < list.tagCount(); i++)
        {
            String id = list.getStringTagAt(i);
            // id format: slot:name
            if (id.startsWith(slot.name() + ":")) return id.substring(slot.name().length() + 1);
        }
        return null;
    }

    public float getRecoilMultiplier(ItemStack stack)
    {
        float m = 1.0F;
        for (AttachmentItem.Slot s : AttachmentItem.Slot.values())
        {
            String id = getAttachmentId(stack, s);
            if (id != null) m *= findAttachment(id).getRecoilMultiplier();
        }
        return m;
    }

    public float getSpreadMultiplier(ItemStack stack)
    {
        float m = 1.0F;
        for (AttachmentItem.Slot s : AttachmentItem.Slot.values())
        {
            String id = getAttachmentId(stack, s);
            if (id != null) m *= findAttachment(id).getSpreadMultiplier();
        }
        return m;
    }

    public float getZoom(ItemStack stack)
    {
        String id = getAttachmentId(stack, AttachmentItem.Slot.SCOPE);
        if (id == null) return 1.0F;
        return findAttachment(id).getZoom();
    }

    private AttachmentItem findAttachment(String name)
    {
        for (Item it : ModItems.ITEMS)
        {
            if (it instanceof AttachmentItem && ((AttachmentItem) it).getAttachmentName().equals(name))
                return (AttachmentItem) it;
        }
        return null;
    }

    public void reload(EntityPlayer player, ItemStack stack)
    {
        int cur = getCurrentAmmo(stack);
        if (cur >= magazineSize) return;
        int need = magazineSize - cur;
        int consumed = 0;
        for (int i = 0; i < player.inventory.getSizeInventory() && consumed < need; i++)
        {
            ItemStack s = player.inventory.getStackInSlot(i);
            if (!s.isEmpty() && s.getItem() == ammoItem)
            {
                int take = Math.min(need - consumed, s.getCount());
                s.shrink(take);
                if (s.isEmpty()) player.inventory.setInventorySlotContents(i, net.minecraft.item.ItemStack.EMPTY);
                consumed += take;
            }
        }
        if (consumed > 0)
        {
            setCurrentAmmo(stack, cur + consumed);
            player.world.playSound(null, player.posX, player.posY, player.posZ,
                    net.minecraft.init.SoundEvents.BLOCK_PISTON_EXTEND, SoundCategory.PLAYERS, 0.7F, 1.5F);
        }
        else
        {
            player.world.playSound(null, player.posX, player.posY, player.posZ,
                    net.minecraft.init.SoundEvents.BLOCK_LEVER_CLICK, SoundCategory.PLAYERS, 0.6F, 1.0F);
        }
    }

    @Override
    public ActionResult<ItemStack> onItemRightClick(World world, EntityPlayer player, EnumHand hand)
    {
        ItemStack stack = player.getHeldItem(hand);
        if (world.isRemote)
        {
            if (!player.isSneaking())
            {
                // recoil on client
                net.minecraft.client.Minecraft mc = net.minecraft.client.Minecraft.getMinecraft();
                if (mc.player == player)
                {
                    ClientEventHandler.applyRecoil(mc, this, stack);
                }
            }
            // attach if sneaking and offhand is attachment
            if (player.isSneaking())
            {
                ItemStack off = player.getHeldItemOffhand();
                if (off.getItem() instanceof AttachmentItem)
                {
                    AttachmentItem att = (AttachmentItem) off.getItem();
                    NBTTagList list = getAttachments(stack);
                    // remove existing in same slot
                    NBTTagList newList = new NBTTagList();
                    for (int i = 0; i < list.tagCount(); i++)
                    {
                        String id = list.getStringTagAt(i);
                        if (!id.startsWith(att.getSlot().name() + ":")) newList.appendTag(new net.minecraft.nbt.NBTTagString(id));
                    }
                    newList.appendTag(new net.minecraft.nbt.NBTTagString(att.getSlot().name() + ":" + att.getAttachmentName()));
                    setAttachments(stack, newList);
                    off.shrink(1);
                    if (off.isEmpty()) player.setHeldItem(EnumHand.OFF_HAND, net.minecraft.item.ItemStack.EMPTY);
                    world.playSound(null, player.posX, player.posY, player.posZ,
                            net.minecraft.init.SoundEvents.BLOCK_ANVIL_USE, SoundCategory.PLAYERS, 0.6F, 1.5F);
                    return new ActionResult<>(EnumActionResult.SUCCESS, stack);
                }
            }
            return new ActionResult<>(EnumActionResult.SUCCESS, stack);
        }

        if (player.getCooldownTracker().hasCooldown(this))
        {
            return new ActionResult<>(EnumActionResult.FAIL, stack);
        }

        if (player.isSneaking())
        {
            // server-side attach handled via client? We'll sync via NBT on item; client already modified, server will sync itemstack? Need server too.
            // To keep simple, handle attach on server as well by checking offhand
            ItemStack off = player.getHeldItemOffhand();
            if (off.getItem() instanceof AttachmentItem)
            {
                AttachmentItem att = (AttachmentItem) off.getItem();
                NBTTagList list = getAttachments(stack);
                NBTTagList newList = new NBTTagList();
                for (int i = 0; i < list.tagCount(); i++)
                {
                    String id = list.getStringTagAt(i);
                    if (!id.startsWith(att.getSlot().name() + ":")) newList.appendTag(new net.minecraft.nbt.NBTTagString(id));
                }
                newList.appendTag(new net.minecraft.nbt.NBTTagString(att.getSlot().name() + ":" + att.getAttachmentName()));
                setAttachments(stack, newList);
                off.shrink(1);
                if (off.isEmpty()) player.setHeldItem(EnumHand.OFF_HAND, net.minecraft.item.ItemStack.EMPTY);
                world.playSound(null, player.posX, player.posY, player.posZ,
                        net.minecraft.init.SoundEvents.BLOCK_ANVIL_USE, SoundCategory.PLAYERS, 0.6F, 1.5F);
                return new ActionResult<>(EnumActionResult.SUCCESS, stack);
            }
        }

        // shooting
        if (!player.capabilities.isCreativeMode)
        {
            int ammo = getCurrentAmmo(stack);
            if (ammo <= 0)
            {
                world.playSound(null, player.posX, player.posY, player.posZ,
                        net.minecraft.init.SoundEvents.BLOCK_LEVER_CLICK, SoundCategory.PLAYERS, 0.6F, 1.0F);
                return new ActionResult<>(EnumActionResult.FAIL, stack);
            }
            setCurrentAmmo(stack, ammo - 1);
        }

        player.getCooldownTracker().setCooldown(this, cooldown);

        float spread = getSpreadMultiplier(stack);
        Vec3d start = player.getPositionEyes(1.0F);
        Vec3d look = player.getLookVec();
        // apply spread
        double rx = (world.rand.nextDouble() - 0.5) * 0.02 * spread;
        double ry = (world.rand.nextDouble() - 0.5) * 0.02 * spread;
        double rz = (world.rand.nextDouble() - 0.5) * 0.02 * spread;
        Vec3d dir = look.add(new Vec3d(rx, ry, rz)).normalize();
        Vec3d end = start.add(dir.scale(range));

        Entity target = findTarget(world, player, start, dir, end);

        if (target != null)
        {
            target.attackEntityFrom(DamageSource.causePlayerDamage(player), damage);
            float kb = knockback * getRecoilMultiplier(stack);
            target.addVelocity(dir.x * kb, 0.1D, dir.z * kb);
            target.velocityChanged = true;
        }

        world.spawnParticle(EnumParticleTypes.SMOKE_LARGE,
                start.x + dir.x * 0.5, start.y + dir.y * 0.5, start.z + dir.z * 0.5,
                dir.x * 0.3, dir.y * 0.3, dir.z * 0.3);
        world.playSound(null, player.posX, player.posY, player.posZ,
                net.minecraft.init.SoundEvents.ENTITY_GENERIC_EXPLODE, SoundCategory.PLAYERS, 0.7F, 2.0F);

        return new ActionResult<>(EnumActionResult.SUCCESS, stack);
    }

    private Entity findTarget(World world, EntityPlayer player, Vec3d start, Vec3d dir, Vec3d end)
    {
        RayTraceResult blockHit = world.rayTraceBlocks(start, end, false, true, false);
        double maxDist = range;
        if (blockHit != null) maxDist = start.distanceTo(blockHit.hitVec);

        Entity closest = null;
        double closestDist = maxDist;
        AxisAlignedBB searchBox = player.getEntityBoundingBox().expand(dir.x * range, dir.y * range, dir.z * range).grow(1.0D);
        List<Entity> entities = world.getEntitiesWithinAABBExcludingEntity(player, searchBox);
        for (Entity e : entities)
        {
            if (!e.canBeCollidedWith()) continue;
            RayTraceResult hit = e.getEntityBoundingBox().grow(0.3D).calculateIntercept(start, end);
            if (hit == null) continue;
            double d = start.distanceTo(hit.hitVec);
            if (d < closestDist)
            {
                closestDist = d;
                closest = e;
            }
        }
        return closest;
    }
}
